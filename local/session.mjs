import { existsSync } from 'node:fs';

const ao3 = 'https://archiveofourown.org';
const loginURL = ao3 + '/users/login';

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

// BrowserContext.request uses the same AO3 session as the sign-in window.
// No credentials, storage state or cookie values are exported to the app.
export function workLoader(context) {
  return async (url, { signal }) => {
    if (!/^https:\/\/archiveofourown\.org\/works\/[1-9]\d{0,17}\?view_full_work=true(?:&view_adult=true)?$/.test(url)) {
      throw new Error('Invalid work URL.');
    }
    signal.throwIfAborted();
    const result = await context.request.get(url, {
      headers: { Accept: 'text/html' }, maxRedirects: 0, timeout: 18000
    });
    try {
      signal.throwIfAborted();
      const status = result.status();
      const headers = new Headers();
      const incoming = result.headers();
      for (const name of ['content-type', 'location']) {
        if (incoming[name]) headers.set(name, incoming[name]);
      }
      const body = status === 200 ? await result.body() : null;
      return new Response(body, { status, headers });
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
      await page.goto(loginURL, { waitUntil: 'domcontentloaded', timeout: 22000 });
      if (version !== generation || page.isClosed()) throw new Error('Window closed.');
      current = { browser, load: workLoader(context) };
    } catch (error) {
      await browser.close().catch(() => {});
      throw error;
    }
  }

  return {
    get load() { return current?.load; },
    open() {
      if (current) return Promise.resolve();
      if (!opening) opening = start(generation).finally(() => { opening = null; });
      return opening;
    },
    close
  };
}
