import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fetchWork } from '../app/api/work/fetch-work.mjs';
import { makeEpub, fileName } from '../public/epub.mjs';
import { unzipSync, strFromU8 } from '../public/fflate.mjs';

test('the server requests the whole page without credentials or automatic redirects', async () => {
  const source = readFileSync(new URL('./fixtures/entire-work.html', import.meta.url), 'utf8');
  const response = await fetchWork('23456789', async (url, options) => {
    assert.equal(url, 'https://archiveofourown.org/works/23456789?view_full_work=true');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'manual');
    return new Response(source, {headers: {'Content-Type': 'text/html; charset=UTF-8'}});
  });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /^text\/plain/);
  assert.equal(await response.text(), source);
});

test('only explicit confirmation changes the AO3 request for this attempt', async () => {
  const requests = [];
  const load = async url => {
    requests.push(url);
    return new Response('<p>Work</p>', {headers: {'Content-Type': 'text/html'}});
  };
  for (const confirm of [undefined, 'true', true, false]) {
    assert.equal((await fetchWork('7', load, confirm)).status, 200);
  }
  const base = 'https://archiveofourown.org/works/7?view_full_work=true';
  assert.deepEqual(requests, [base, base, base + '&view_adult=true', base]);
});

test('only AO3 login redirects report a sign-in requirement and no redirect is followed', async () => {
  for (const location of ['/users/login?restricted=true', 'https://archiveofourown.org/users/login', 'https://example.org/users/login', '/other']) {
    let calls = 0;
    const response = await fetchWork('7', async () => {
      calls++;
      return new Response(null, {status: 302, headers: {location}});
    });
    assert.equal(calls, 1);
    assert.equal(response.status, 403);
    const signIn = (await response.json()).error.includes('sign-in');
    assert.equal(signIn, location.startsWith('/users/') || location.startsWith('https://archiveofourown.org/'));
  }
});

test('invalid IDs, redirects, unavailable pages and rate limits fail safely', async () => {
  for (const id of [null, [], 42, '42?x=1', 'https://example.org/']) {
    assert.equal((await fetchWork(id, () => assert.fail())).status, 400);
  }
  for (const [status, expected] of [[302,403], [403,403], [404,404], [429,429], [503,502]]) {
    const res = await fetchWork('7', () => new Response(null, {status}));
    assert.equal(res.status, expected);
    assert.ok((await res.json()).error);
  }
});

test('EPUB has a stored MIME entry, metadata, spine and navigation for every chapter', () => {
  const book = {title:'Salt & Stardust', author:'PaperBoat', lang:'en', preface:'<p>A story.</p>',
    chapters: [{title:'Low Tide', body:'<p>Hello</p>'}, {title:'The Reply', body:'<p>🐾</p>'}]};
  const bytes = makeEpub(book);
  assert.equal(strFromU8(bytes.slice(30,58)), 'mimetypeapplication/epub+zip');
  assert.equal(bytes[8], 0);
  assert.equal(bytes[28], 0);
  const files = unzipSync(bytes);
  const get = key => strFromU8(files[key]);
  assert.match(get('META-INF/container.xml'), /EPUB\/content.opf/);
  assert.match(get('EPUB/content.opf'), /Salt &amp; Stardust/);
  assert.match(get('EPUB/content.opf'), /<itemref idref="ch1"\/><itemref idref="ch2"\/>/);
  assert.match(get('EPUB/nav.xhtml'), /ch2.xhtml">The Reply/);
  assert.match(get('EPUB/toc.ncx'), /ch1.xhtml/);
  assert.match(get('EPUB/ch2.xhtml'), /🐾/);
  assert.equal(fileName(book),'Salt & Stardust - PaperBoat.epub');
});
