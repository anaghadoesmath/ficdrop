import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseWork, linksFor } from '../public/work.mjs';

test('work URLs, collection links, and chapters identify the whole work', () => {
  for (const sample of [
    '  12345678  ',
    'archiveofourown.org/works/12345678',
    'https://archiveofourown.org/works/12345678/?view_full_work=true#main',
    'HTTPS://WWW.ARCHIVEOFOUROWN.ORG/works/12345678/chapters/123456789?view_adult=true#workskin',
    'http://ao3.org/collections/My_Works_2026/works/12345678/chapters/42/',
    'https://archiveofourown.org/downloads/12345678/Work_Title.epub?updated_at=1'
  ]) {
    assert.deepEqual(parseWork(sample), {id: '12345678'}, sample);
  }
});

test('rejects unrelated sites, unsupported paths and malformed IDs', () => {
  for (const sample of [
    '', '0', '-2', '01', '1234567890123456789', '123 and 234', '7.5',
    'https://notarchiveofourown.org/works/5',
    'https://archiveofourown.org@other.example/works/123',
    'https://other.example@archiveofourown.org/works/123',
    'https://archiveofourown.org.example/works/123',
    'https://archiveofourown.org:8888/works/123',
    'ftp://archiveofourown.org/works/123',
    'javascript:alert(1)', 'archiveofourown.org/users/John',
    'https://archiveofourown.org/series/1234',
    'https://archiveofourown.org/chapters/5678',
    'https://archiveofourown.org/works/12/chapters/0',
    'https://archiveofourown.org/works/12/bookmarks',
    'https://archiveofourown.org/works/12%2f3'
  ]) {
    assert.ok(parseWork(sample).error, sample);
  }
});

test('download requests use only the ID on the official HTTPS origin', () => {
  const {id} = parseWork('http://ao3.org/works/42/chapters/91?private=abc#comment_11');
  assert.deepEqual(linksFor(id), {
    work: 'https://archiveofourown.org/works/42',
    entire: 'https://archiveofourown.org/works/42?view_full_work=true'
  });
  assert.throws(() => linksFor('42/../7'));
});
