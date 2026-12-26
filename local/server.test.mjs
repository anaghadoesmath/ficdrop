import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { request } from 'node:http';
import { createServer } from './server.mjs';

// Only the local loopback server is real. Every AO3 response is a test double.
async function start(t, load = () => { throw new Error('Unexpected AO3 request'); }) {
  const upstream = t.mock.fn(load);
  const server = createServer(upstream);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const {port} = server.address();
  const origin = 'http://127.0.0.1:' + port;

  // Use node:http to test exact Host headers, paths, and chunked request bodies.
  function send(path, {method = 'GET', headers = {}, chunks = []} = {}) {
    return new Promise((resolve, reject) => {
      const req = request({hostname: '127.0.0.1', port, path, method, headers, agent: false});
      req.on('error', reject);
      req.on('response', res => {
        const data = [];
        res.on('error', reject);
        res.on('data', chunk => data.push(chunk));
        res.on('end', () => resolve({
          status: res.statusCode, headers: res.headers, body: Buffer.concat(data)
        }));
      });
      for (const chunk of chunks) req.write(chunk);
      req.end();
    });
  }
  function post(body, headers = {}) {
    return send('/api/work', {
      method: 'POST', headers: {origin, 'content-type': 'application/json', ...headers},
      chunks: [JSON.stringify(body)]
    });
  }
  return {send, post, origin, upstream};
}

test('public UI and its modules are available without a session', async t => {
  const {send, upstream} = await start(t);
  const root = await send('/');
  assert.equal(root.status, 200);
  assert.match(root.headers['content-type'], /^text\/html/);
  assert.match(root.body.toString(), /Ficdrop/);
  assert.match(root.body.toString(), /app\.mjs/);
  const head = await send('/index.html', {method: 'HEAD'});
  assert.equal(head.status, 200);
  assert.equal(head.body.length, 0);

  const resources = {
    'javascript': ['app.mjs', 'source.mjs', 'work.mjs', 'extract.mjs', 'document.mjs', 'epub.mjs', 'fflate.mjs'],
    'text/css': ['style.css'],
    'image/png': ['twilight.png', 'portrait.png'],
    'image/svg+xml': ['book.svg', 'ficdrop.svg'],
    'font/woff2': ['nunito.woff2']
  };
  for (const [type, files] of Object.entries(resources)) {
    for (const file of files) {
      const res = await send('/' + file);
      assert.equal(res.status, 200, file);
      assert.ok(res.headers['content-type'].includes(type), file);
      assert.ok(res.body.length > 0, file);
    }
  }
  for (const path of ['/server.mjs', '/local/server.mjs', '/../web/app/api/work/fetch-work.mjs',
    '/%2e%2e/server.mjs', '/.git/config', '/package.json']) {
    assert.equal((await send(path)).status, 404, path);
  }
  assert.equal(upstream.mock.callCount(), 0);
});

test('requests must address this loopback port and POST from the same origin', async t => {
  const {send, post, upstream} = await start(t);
  assert.equal((await send('/', {headers: {host: 'example.org'}})).status, 403);
  const body = {id: '123'};
  for (const headers of [
    {host: 'example.org'}, {host: '127.0.0.1:1'}, {origin: 'null'},
    {origin: 'https://example.org'}, {origin: 'http://127.0.0.1:1'}
  ]) {
    assert.equal((await post(body, headers)).status, 403);
  }
  const noOrigin = await send('/api/work', {
    method: 'POST', headers: {'content-type': 'application/json'}, chunks: [JSON.stringify(body)]
  });
  assert.equal(noOrigin.status, 403);
  assert.equal(upstream.mock.callCount(), 0);
});

test('invalid methods, payloads and oversized bodies never trigger an AO3 request', async t => {
  const {send, post, origin, upstream} = await start(t);
  assert.equal((await send('/api/work')).status, 405);
  assert.equal((await send('/style.css', {method: 'POST', headers: {origin}})).status, 405);
  assert.equal((await post({id: '1'}, {'content-type': 'text/plain'})).status, 415);
  const headers = {origin, 'content-type': 'application/json'};
  const malformed = await send('/api/work', {method: 'POST', headers, chunks: ['{']});
  assert.equal(malformed.status, 400);
  for (const id of [undefined, null, false, 7, [], '0', '1?x=2', 'https://example.org/works/4']) {
    const res = await post({id});
    assert.equal(res.status, 400);
    assert.ok(JSON.parse(res.body).error);
  }
  const large = JSON.stringify({id: '1', extra: 'x'.repeat(2048)});
  for (const framing of [{'content-length': String(large.length)}, {'transfer-encoding': 'chunked'}]) {
    const res = await send('/api/work', {
      method: 'POST', headers: {...headers, ...framing}, chunks: [large.slice(0, 900), large.slice(900)]
    });
    assert.equal(res.status, 413);
  }
  assert.equal(upstream.mock.callCount(), 0);
});

test('a public work is returned as inert text and confirmation applies only to that request', async t => {
  const work = '<div id="chapters"><div class="userstuff">Two stars ✨</div></div>';
  const {post, upstream} = await start(t, () => new Response(work, {
    headers: {'Content-Type': 'text/html; charset=utf-8'}
  }));
  const url = 'https://archiveofourown.org/works/42?view_full_work=true';
  for (const confirmed of [undefined, true, false]) {
    const result = await post({id: '42', confirmed}, {cookie: 'test=local', authorization: 'Bearer dummy'});
    assert.equal(result.status, 200);
    assert.match(result.headers['content-type'], /^text\/plain/);
    assert.match(result.headers['cache-control'], /no-store/);
    assert.equal(result.headers['x-content-type-options'], 'nosniff');
    assert.equal(result.body.toString(), work);
    const [target, options] = upstream.mock.calls.at(-1).arguments;
    assert.equal(String(target), confirmed ? url + '&view_adult=true' : url);
    assert.equal(options.redirect, 'manual');
    const headers = new Headers(options.headers);
    assert.equal(headers.has('cookie'), false);
    assert.equal(headers.has('authorization'), false);
  }
  assert.equal(upstream.mock.callCount(), 3);
});

test('AO3 errors are reported as JSON without exposing the response page', async t => {
  const statuses = [403, 404, 503, 429];
  const {post, upstream} = await start(t, () => new Response('upstream page', {
    status: statuses.shift(), headers: {'Content-Type': 'text/html'}
  }));
  for (const expected of [403, 404, 502, 429]) {
    const result = await post({id: '42'});
    assert.equal(result.status, expected);
    assert.match(result.headers['content-type'], /^application\/json/);
    assert.ok(JSON.parse(result.body).error);
    assert.doesNotMatch(result.body.toString(), /upstream page/);
  }
  assert.equal(upstream.mock.callCount(), 4);
});

test('one rate limit pauses the entire local server without retrying', async t => {
  const {post, upstream} = await start(t, () => new Response('slow down', {
    status: 429, headers: {'retry-after': '75'}
  }));
  for (const id of ['7', '7', '8']) {
    const res = await post({id});
    assert.equal(res.status, 429);
    assert.ok(Number(res.headers['retry-after']) > 0);
    assert.ok(Number(res.headers['retry-after']) <= 75);
  }
  assert.equal(upstream.mock.callCount(), 1);
});

test('a concurrent second download does not create a second work request', async t => {
  const entered = Promise.withResolvers();
  const release = Promise.withResolvers();
  const {post, upstream} = await start(t, async () => {
    entered.resolve();
    await release.promise;
    return new Response('work', {headers: {'content-type':'text/html'}});
  });
  const first = post({id:'42'});
  await entered.promise;
  try {
    assert.equal((await post({id:'42'})).status, 409);
    assert.equal(upstream.mock.callCount(), 1);
  } finally {
    release.resolve();
  }
  assert.equal((await first).status, 200);
});
