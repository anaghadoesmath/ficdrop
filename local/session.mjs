import { existsSync } from 'node:fs';

const ao3 = 'https://archiveofourown.org';
const loginURL = ao3 + '/users/login';
const allowedWork = /^https:\/\/archiveofourown\.org\/works\/([1-9]\d{0,17})\?view_full_work=true(?:&view_adult=true)?$/;

async function launchBrowser() {
  const { chromium } = await import('playwright-core');
  const choices = process.platform === 'win32' ? ['msedge', 'chrome'] : ['chrome', 'msedge'];
  const options = choices.map(channel => ({ channel }));
  if (process.platform === 'linux') {
    for (const file of ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium']) {
      if (existsSync(file)) options.push({ executablePath: file });
    }
  }
  if (existsSync(chromium.executablePath())) options.push({});
  for (const choice of options) {
    try {
      // This is a fresh, visible browser with its own temporary profile.
      return await chromium.launch({ ...choice, headless: false, chromiumSandbox: true, timeout: 12000 });
    } catch { /* Try the next locally installed browser. */ }
  }
  throw new Error('No compatible browser available.');
}

async function workResponse(result) {
  const status = result.status();
  const incoming = result.headers();
  const headers = new Headers();
  for (const name of ['content-type', 'location', 'retry-after']) {
    if (incoming[name]) headers.set(name, incoming[name]);
  }
  const body = status === 200 && headers.get('content-type')?.includes('text/html')
    ? await result.body() : null;
  return new Response(body, {status, headers});
}

// A click on Download opens one work document. Skip embedded resources, scripts
// and frames. Once navigation starts, its result is final, including any 429.
export function guestWorkLoader(launch = launchBrowser, direct = fetch) {
  return async (url, options) => {
    if (!allowedWork.test(url)) throw new Error('Invalid work URL.');
    const {signal} = options;
    signal.throwIfAborted();
    let browser;
    try {
      browser = await launch();
    } catch {
      // A computer without a supported browser can still read public links.
      // This happens before any connection has been made to AO3.
      signal.throwIfAborted();
      return direct(url, options);
    }
    const stop = () => { void browser.close().catch(() => {}); };
    signal.addEventListener('abort', stop, {once: true});
    try {
      signal.throwIfAborted();
      const context = await browser.newContext({
        acceptDownloads: false, javaScriptEnabled: false, serviceWorkers: 'block'
      });
      const page = await context.newPage();
      let started = false;
      await context.route('**/*', route => {
        const req = route.request();
        if (!started && req.isNavigationRequest() && req.url() === url && req.method() === 'GET') {
          started = true;
          return route.continue();
        }
        return route.abort();
      });
      // Capture the original headers, even when an empty HTTP error page
      // aborts navigation or the browser follows a redirect to a login page.
      let first;
      page.on('response', response => {
        if (!first && response.url() === url && response.request().isNavigationRequest()) first = response;
      });
      try {
        await page.goto(url, {waitUntil: 'domcontentloaded', timeout: 18000});
      } catch (err) {
        if (!first || first.status() === 200) throw err;
      }
      if (!first) throw new Error('Missing work response.');
      return await workResponse(first);
    } finally {
      signal.removeEventListener('abort', stop);
      await browser.close().catch(() => {});
    }
  };
}

// Reuse a complete work the reader already opened in the dedicated window.
// Read only the matching work body and chapter/language metadata. Never query
// login forms, profiles, comments, or tabs outside this temporary context.
async function openWork(context, id) {
  const path = new RegExp('^/(?:collections/[^/]+/)?works/' + id + '(?:/chapters/[1-9][0-9]*)?/?$');
  for (const page of context.pages()) {
    const url = new URL(page.url());
    if (url.origin !== ao3 || !path.test(url.pathname)) continue;
    const html = await page.evaluate(expected => {
      if (location.href !== expected || document.readyState === 'loading') return null;
      const work = document.querySelector('#workskin');
      const section = work?.querySelector('#chapters');
      const stats = document.querySelector('dd.chapters');
      const expectedCount = Number(stats?.textContent.trim().match(/^\d+/)?.[0]);
      if (!section || !work.querySelector('.preface .title') || !expectedCount) return null;
      const actual = section.querySelectorAll(':scope > .chapter:not(.draft), :scope > .userstuff').length;
      if (actual !== expectedCount) return null;
      const copy = work.cloneNode(true);
      copy.querySelectorAll('input, form, script, style, iframe, object, embed, meta').forEach(n => n.remove());
      const language = document.querySelector('dd.language[lang]');
      return '<dl>' + (language?.outerHTML || '') + stats.outerHTML + '</dl>' + copy.outerHTML;
    }, url.href).catch(() => null);
    if (html) return new Response(html, { headers: {'Content-Type': 'text/html'} });
  }
  return null;
}

// BrowserContext.request uses the same AO3 session as the sign-in window.
// No credentials, storage state or cookie values are exported to the app.
export function workLoader(context) {
  return async (url, { signal }) => {
    if (!allowedWork.test(url)) {
      throw new Error('Invalid work URL.');
    }
    signal.throwIfAborted();
    const result = await context.request.get(url, {
      headers: { Accept: 'text/html' }, maxRedirects: 0, timeout: 18000
    });
    try {
      signal.throwIfAborted();
      return await workResponse(result);
    } finally {
      await result.dispose();
    }
  };
}

export function createSession(launch = launchBrowser) {
  let current = null;
  let opening = null;
  let generation = 0;

  function close() {
    generation++;
    const instance = current;
    current = null;
    return instance?.browser.close().catch(() => {});
  }

  async function start(version) {
    const browser = await launch();
    try {
      const context = await browser.newContext({ acceptDownloads: false });
      const page = await context.newPage();
      page.once('close', () => {
        if (current?.browser === browser) void close();
      });
      browser.once('disconnected', () => {
        if (current?.browser === browser) current = null;
      });
      // The reader types credentials on AO3 itself. No form inspection, page
      // scripts, recording, exported profiles or automatic form submissions.
      const response = await page.goto(loginURL, { waitUntil: 'domcontentloaded', timeout: 22000 });
      if (response?.status() === 429) {
        throw Object.assign(new Error('Rate limited'), {status: 429, retryAfter: response.headers()['retry-after']});
      }
      if (version !== generation || page.isClosed()) throw new Error('Window closed.');
      current = { browser, context, load: workLoader(context) };
    } catch (error) {
      await browser.close().catch(() => {});
      throw error;
    }
  }

  return {
    get load() { return current?.load; },
    async readOpen(id) {
      if (!current || !/^[1-9]\d{0,17}$/.test(id)) return null;
      const active = current;
      const work = await openWork(active.context, id);
      return current === active ? work : null;
    },
    open() {
      if (current) return Promise.resolve();
      if (!opening) opening = start(generation).finally(() => { opening = null; });
      return opening;
    },
    close
  };
}
