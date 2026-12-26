import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EventEmitter, once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { createServer } from './server.mjs';
import { createSession, workLoader } from './session.mjs';

function fixture() {
  const page = new EventEmitter();
  const browser = new EventEmitter();
  const requests = [];
  let signedIn = false;
  let disposed = 0;
  page.goto = async url => { assert.equal(url, 'https://archiveofourown.org/users/login'); };
  page.isClosed = () => false;
  browser.close = async () => { browser.emit('disconnected'); };
  browser.newContext = async () => ({
    pages: () => [],
    newPage: async () => page,
    request: {
      get: async (url, options) => {
        requests.push({url, options});
        return {
          status: () => signedIn ? 200 : 302,
          headers: () => signedIn ? {'content-type': 'text/html', 'set-cookie': 'ignored'} :
            {location: '/users/login?restricted=true'},
          body: async () => Buffer.from('<div>Authenticated work</div>'),
          dispose: async () => { disposed++; }
        };
      }
    }
  });
  return {
    page, requests, session: createSession(async () => browser),
    signIn() { signedIn = true; },
    disposeCount() { return disposed; }
  };
}

test('a private launch link controls the AO3 window and scopes access to the signed-in session', async t => {
  const fake = fixture();
  const key = randomUUID();
  const server = createServer(async () => new Response(null, {
    status: 302, headers: {location: '/users/login?restricted=true'}
  }), {session: fake.session, key});
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const origin = 'http://127.0.0.1:' + server.address().port;
  const post = (route, data, token = key) => fetch(origin + '/api/' + route, {
    method: 'POST', body: JSON.stringify(data),
    headers: {origin, 'Content-Type': 'application/json', 'X-Ficdrop-Session': token}
  });
  assert.equal((await post('session', {action: 'open'}, '')).status, 403);
  assert.equal((await post('session', {action: 'status'}, 'wrong')).status, 403);
  assert.equal((await post('session', {action: 'other'})).status, 400);
  assert.deepEqual(await (await post('session', {action: 'open'})).json(), {open: true});
  assert.equal((await post('work', {id: '7'})).status, 403);
  fake.signIn();
  assert.equal((await post('work', {id: '7'}, 'another-launch')).status, 403);
  const work = await post('work', {id: '7', confirmed: true});
  assert.equal(work.status, 200);
  assert.equal(work.headers.get('set-cookie'), null);
  assert.equal(await work.text(), '<div>Authenticated work</div>');
  assert.deepEqual(fake.requests.map(r => r.url), [
    'https://archiveofourown.org/works/7?view_full_work=true',
    'https://archiveofourown.org/works/7?view_full_work=true&view_adult=true'
  ]);
  assert.ok(fake.requests.every(r => r.options.maxRedirects === 0));
  assert.equal(fake.disposeCount(), 2);
  assert.deepEqual(await (await post('session', {action: 'close'})).json(), {open: false});
  assert.equal((await post('work', {id: '7'})).status, 403);
});

test('closing the AO3 window ends access automatically', async () => {
  const fake = fixture();
  await fake.session.open();
  assert.equal(typeof fake.session.load, 'function');
  fake.page.emit('close');
  assert.equal(fake.session.load, undefined);
});

test('authenticated requests are restricted to exact AO3 work URLs', async () => {
  const load = workLoader({});
  for (const url of ['https://example.org/works/7?view_full_work=true',
    'https://archiveofourown.org/users/login', 'https://archiveofourown.org/works/7?view_full_work=true&other=1']) {
    await assert.rejects(load(url, {signal: new AbortController().signal}), /Invalid work URL/);
  }
});

test('the guest window makes a single work navigation and never falls back after a response', async t => {
  const {guestWorkLoader} = await import('./session.mjs');
  const target = 'https://archiveofourown.org/works/42?view_full_work=true';
  const fallback = t.mock.fn(() => assert.fail('unexpected second request'));
  const calls = [];
  let closed = 0;
  for (const status of [200,429]) {
    const result = {
      url: () => target, status: () => status, request: () => ({isNavigationRequest: () => true}),
      headers: () => ({'content-type':'text/html', 'retry-after':'90', 'set-cookie':'private'}),
      body: async () => { assert.equal(status, 200); return Buffer.from('whole work'); }
    };
    const launch = async () => ({
      newContext: async () => ({
        route: async () => {},
        newPage: async () => Object.assign(new EventEmitter(), {
          async goto(url) { calls.push(url); this.emit('response', result); return result; }
        })
      }),
      close: async () => { closed++; }
    });
    const response = await guestWorkLoader(launch, fallback)(target, {signal: AbortSignal.timeout(5000)});
    assert.equal(response.status, status);
    assert.equal(response.headers.get('set-cookie'), null);
    assert.equal(response.headers.get('retry-after'), '90');
    assert.equal(await response.text(), status === 200 ? 'whole work' : '');
  }
  assert.equal(fallback.mock.callCount(), 0);
  assert.deepEqual(calls,[target,target]);
  assert.equal(closed,2);
});

test('a public link can use direct retrieval if a browser cannot start, never after navigation', async t => {
  const {guestWorkLoader} = await import('./session.mjs');
  const direct = t.mock.fn(async () => new Response('direct'));
  const load = guestWorkLoader(async () => {throw new Error('No browser');}, direct);
  const options = {signal: AbortSignal.timeout(1000)};
  await assert.rejects(load('https://example.org/works/1', options), /Invalid/);
  const url='https://archiveofourown.org/works/1?view_full_work=true';
  assert.equal(await (await load(url, options)).text(), 'direct');
  assert.equal(direct.mock.callCount(),1);
});
