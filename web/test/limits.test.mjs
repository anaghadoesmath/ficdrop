import {test} from 'node:test';
import assert from 'node:assert/strict';
import {retryWindow} from '../public/limits.mjs';
import {requestWork} from '../public/source.mjs';
import {fetchWork} from '../app/api/work/fetch-work.mjs';

const start = Date.UTC(2026, 0, 10, 12);
const httpDate = new Date(start + 90_000).toUTCString();

function stubStorage(t, storage) {
  // Preserve the descriptor without invoking Node's optional localStorage getter.
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {value: storage, configurable: true});
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  });
}

test('Retry-After accepts delay seconds and an absolute HTTP date', () => {
  assert.deepEqual(retryWindow(' 45 ', start), {until: start + 45_000, specified: true});
  assert.deepEqual(retryWindow(httpDate, start), {until: start + 90_000, specified: true});
});

test('missing, malformed or expired delays use a two-minute local pause', () => {
  for (const value of [null, undefined, '', 'unknown', '-3', '1.5', '0', '9'.repeat(50),
    'invalid GMT', new Date(start - 1000).toUTCString()]) {
    assert.deepEqual(retryWindow(value, start), {until: start + 120_000, specified: false}, String(value));
  }
});

test('the guest API forwards only bounded Retry-After values from an upstream 429', async t => {
  for (const value of ['45', httpDate, null, '1'.repeat(65)]) {
    const headers = new Headers({
      'Set-Cookie': 'session=private',
      'Location': 'https://example.org/',
      'X-Ficdrop-Wait': 'suggested',
      'X-Private': 'private',
      'Content-Type': 'text/html',
      'Cache-Control': 'public'
    });
    if (value !== null) headers.set('Retry-After', value);
    const load = t.mock.fn(async () => new Response('private upstream body', {status: 429, headers}));
    const response = await fetchWork('123', load);
    assert.equal(load.mock.callCount(), 1);
    assert.equal(response.status, 429);
    assert.equal(response.headers.get('Retry-After'), value && value.length <= 64 ? value : null);
    for (const name of ['Set-Cookie', 'Location', 'X-Ficdrop-Wait', 'X-Private']) {
      assert.equal(response.headers.has(name), false, name);
    }
    assert.match(response.headers.get('Cache-Control'), /no-store/);
    assert.match(response.headers.get('Content-Type'), /^application\/json/);
    const {error} = await response.json();
    assert.ok(error);
    assert.doesNotMatch(error, /private upstream body/);
  }
});

test('a rate-limited page blocks all repeats until expiry and shares no work IDs', async t => {
  let now = start;
  t.mock.method(Date, 'now', () => now);
  const stored = new Map();
  stubStorage(t, {getItem: key => stored.get(key), setItem: (key, value) => stored.set(key, value)});
  const responses = [
    new Response(null, {status: 429, headers: {'Retry-After': httpDate}}),
    new Response(null, {status: 429, headers: {'Retry-After': 'not a date'}}),
    new Response('work page')
  ];
  const fetch = t.mock.method(globalThis, 'fetch', async () => responses.shift());
  const first = start + 90_000;
  await assert.rejects(requestWork('23456789'), {retryAt: first});
  await assert.rejects(requestWork('23456789', true), {retryAt: first});
  now = first - 1;
  await assert.rejects(requestWork('98765432'), {retryAt: first});
  assert.equal(fetch.mock.callCount(), 1);
  assert.deepEqual([...stored.values()].map(value => JSON.parse(value)), [{until: first, specified: true}]);

  // A fresh module simulates another tab sharing storage but not memory.
  const other = await import('../public/limits.mjs?second-tab');
  assert.equal(other.currentLimit().retryAt, first);
  now = first;
  assert.equal(other.currentLimit(), null);
  const second = first + 120_000;
  await assert.rejects(requestWork('98765432'), {retryAt: second});
  now = second - 1;
  await assert.rejects(requestWork('98765432'), {retryAt: second});
  assert.equal(fetch.mock.callCount(), 2);
  now = second;
  assert.equal(await requestWork('98765432'), 'work page');
  assert.equal(fetch.mock.callCount(), 3);
});

test('blocked storage keeps the longer pause in memory and marks suggested delays as local', async t => {
  function blocked() { throw new Error('Storage disabled'); }
  stubStorage(t, {getItem: blocked, setItem: blocked});
  const {rememberLimit, currentLimit} = await import('../public/limits.mjs?no-storage');
  const result = rememberLimit(new Response(null, {
    status: 429, headers: {'Retry-After': '60', 'X-Ficdrop-Wait': 'suggested'}
  }), start);
  assert.equal(result.retryAt, start + 60_000);
  assert.match(result.message, /without giving a reset time/);
  rememberLimit(new Response(null, {status: 429, headers: {'Retry-After': '2'}}), start + 1000);
  assert.equal(currentLimit(start + 3000).retryAt, result.retryAt);
  assert.equal(currentLimit(result.retryAt), null);
});
