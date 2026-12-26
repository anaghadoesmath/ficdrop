import { escapeXml as xml } from './epub.mjs';
import { parseWork, linksFor } from './work.mjs';
import { parsePage } from './document.mjs';

const text = node => node?.textContent.replace(/\s+/g, ' ').trim() || '';
const keep = new Set('p div blockquote pre code em i b strong s del u sub sup small mark span ol ul li h2 h3 h4 h5 h6 ruby rt rp abbr'.split(' '));
const drop = new Set('script style iframe object noscript template form input button nav svg math audio video embed'.split(' '));

function absolute(value) {
  if (!value || value.startsWith('#')) return '';
  try {
    const url = new URL(value, 'https://archiveofourown.org/');
    return ['http:', 'https:'].includes(url.protocol) ? xml(url.href) : '';
  } catch { return ''; }
}

// Produce XHTML solely from an allowlist. No third-party style rules, executable
// markup or remotely loading resources get copied to the reader.
function markup(node) {
  if (node.nodeType === 3) return xml(node.nodeValue);
  if (node.nodeType !== 1 || drop.has(node.localName) || node.matches('.landmark, .endnote-link, [hidden]')) return '';
  const tag = node.localName;
  if (tag === 'br' || tag === 'hr') return '<' + tag + '/>';
  if (tag === 'img') {
    const description = xml(node.getAttribute('alt') || 'Illustration');
    const src = absolute(node.getAttribute('src'));
    return src && !node.closest('a') ? `<a href="${src}">[${description}]</a>` : '[' + description + ']';
  }
  const inner = content(node);
  if (tag === 'a') {
    const href = absolute(node.getAttribute('href'));
    return href ? `<a href="${href}">${inner}</a>` : inner;
  }
  if (!keep.has(tag)) return inner;
  const align = node.getAttribute('align') || node.style?.textAlign;
  const style = ['right', 'center', 'justify'].includes(align) ? ` class="${align}"` : '';
  return `<${tag}${style}>${inner}</${tag}>`;
}

function content(node) {
  return node ? Array.from(node.childNodes, markup).join('') : '';
}

function notes(parent) {
  if (!parent) return '';
  return Array.from(parent.querySelectorAll('blockquote.userstuff'), block => {
    if (block.parentElement.closest('blockquote.userstuff')) return '';
    const heading = text(block.previousElementSibling).replace(/:$/, '');
    return `<div class="notes"><h2>${xml(heading || 'Notes')}</h2>${content(block)}</div>`;
  }).join('');
}

function chapter(title, body, before, after, position) {
  if (!body || !(text(body) || body.querySelector('img'))) {
    throw new Error('A chapter is missing. Save the Entire Work page and import it again.');
  }
  return {title: title || 'Chapter ' + position, body: before + content(body) + after};
}

function sourceId(doc) {
  for (const link of doc.querySelectorAll('link[rel="canonical"], #preface .message a, .chapter .title a, .work .actions a')) {
    const href = link.getAttribute('href');
    if (!href) continue;
    const {id} = parseWork(href.startsWith('/') ? 'https://archiveofourown.org' + href : href);
    if (id) return id;
  }
}

export class ContentWarning extends Error {
  constructor() {
    super('AO3 returned a content warning. Use the work link to review it.');
  }
}

// A login form also appears in the guest header on ordinary AO3 pages.
// Only recognize the actual work warning and never follow a supplied href.
function isWarning(doc, id) {
  if (doc.querySelector('#chapters')) return false;
  for (const link of doc.querySelectorAll('.caution + .actions a[href*="view_adult"], #main .actions a[href*="view_adult"]')) {
    try {
      const url = new URL(link.getAttribute('href'), 'https://archiveofourown.org/');
      if (url.origin !== 'https://archiveofourown.org' || url.searchParams.get('view_adult') !== 'true') continue;
      const found = parseWork(url.href).id;
      if (found && (!id || id === found)) return true;
    } catch { /* Ignore unrelated or malformed links. */ }
  }
  return false;
}

export function readWork(html, id, dom = document) {
  const doc = parsePage(html, dom);
  const section = doc.querySelector('#chapters');
  const front = doc.querySelector('#preface, #workskin .preface, .preface.group');
  const title = text(front?.querySelector('h1, h2.title'));
  if (!title || !section) {
    if (isWarning(doc, id)) throw new ContentWarning();
    if (doc.querySelector('#main form[action*="/users/login"], #main.sessions form[action*="login"]')) {
      throw new Error('AO3 returned a login page. This work requires a signed-in AO3 account.');
    }
    throw new Error(id ? 'AO3 didn’t return the story. Check the work on AO3, then try again.' :
      'No story found. Use the full AO3 work page or its HTML download.');
  }
  const author = text(front.querySelector('.byline')).replace(/^by\s+/i, '') || 'Anonymous';
  const chapters = [];
  for (const child of section.children) {
    if (child.matches('.chapter:not(.draft)')) {
      const body = Array.from(child.children).find(el => el.matches('.userstuff'));
      const head = child.querySelector('.preface .title');
      chapters.push(chapter(text(head), body, notes(body?.previousElementSibling),
        notes(body?.nextElementSibling), chapters.length + 1));
    } else if (child.matches('div.userstuff')) {
      const prev = child.previousElementSibling;
      const next = child.nextElementSibling;
      const meta = prev?.matches('.meta.group') ? prev : null;
      const end = next?.matches('[id^="endnotes"]') ? next : null;
      chapters.push(chapter(text(meta?.querySelector('h2.heading')), child, notes(meta), notes(end), chapters.length + 1));
    }
  }
  if (!chapters.length) throw new Error('No readable chapters found. Save the Entire Work page as HTML.');
  const expected = text(doc.querySelector('dd.chapters')).match(/^\d+/)?.[0] ||
    text(doc.querySelector('#preface dl.tags')).match(/Chapters:\s*(\d+)\s*\//i)?.[1];
  if (Number(expected) > chapters.length) {
    throw new Error(`Only ${chapters.length} of ${expected} chapters found. Open Entire Work on AO3 first.`);
  }
  chapters.at(-1).body += notes(doc.querySelector('#work_endnotes, #afterword #endnotes, .afterword .end.notes'));
  const workId = id || sourceId(doc);
  const lang = doc.querySelector('dd.language[lang], #workskin[lang], #chapters[lang]')?.getAttribute('lang');
  return {
    title, author, preface: notes(front), chapters,
    lang: lang && /^[a-z]{2,3}(-[\w]+)*$/i.test(lang) ? lang : 'und',
    source: workId ? linksFor(workId).work : ''
  };
}
