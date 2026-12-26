import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, realpathSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer as httpServer } from 'node:http';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { fetchWork } from '../web/app/api/work/fetch-work.mjs';
import { createSession, guestWorkLoader } from './session.mjs';
import { retryWindow } from '../web/public/limits.mjs';

const host = '127.0.0.1';
const maxBody = 1024;
const page = new URL('../web/app/downloader.html', import.meta.url);
const files = new Map([
  ['/', [page, 'text/html; charset=utf-8']],
  ['/index.html', [page, 'text/html; charset=utf-8']]
]);

// No user-controlled string is ever used as a filesystem path.
for (const [type, names] of [
  ['text/javascript; charset=utf-8', ['app.mjs', 'work.mjs', 'limits.mjs', 'document.mjs',
    'extract.mjs', 'epub.mjs', 'fflate.mjs']],
  ['text/css; charset=utf-8', ['style.css']],
  ['image/svg+xml', ['book.svg', 'ficdrop.svg']],
  ['image/png', ['portrait.png', 'twilight.png']],
  ['font/woff2', ['nunito.woff2']],
  ['text/plain; charset=utf-8', ['Nunito-LICENSE.txt', 'fflate-LICENSE.txt']]
]) {
  for (const name of names) files.set('/' + name, [new URL('../web/public/' + name, import.meta.url), type]);
}

files.set('/source.mjs', [new URL('./source.mjs', import.meta.url), 'text/javascript; charset=utf-8']);

function reject(res, status, error) {
  res.writeHead(status, {'Content-Type': 'application/json; charset=utf-8', 'Connection': 'close'});
  res.end(JSON.stringify({error}));
}

function waitResponse(res, pause) {
  const delay = Math.max(1, Math.ceil((pause.until - Date.now()) / 1000));
  res.setHeader('Retry-After', String(delay));
  if (!pause.specified) res.setHeader('X-Ficdrop-Wait', 'suggested');
  return reject(res, 429, 'AO3 is limiting requests. Please wait before trying again.');
}

async function handle(req, res, load, session, key, traffic) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");

  const authority = host + ':' + req.socket.localPort;
  const origin = 'http://' + authority;
  const from = req.headers.origin;
  if (req.headers.host !== authority || (from !== undefined && from !== origin)) {
    return reject(res, 403, 'Open the local address shown in the terminal.');
  }

  const path = req.url.split('?')[0];
  if (path !== '/api/work' && path !== '/api/session') {
    const asset = files.get(path);
    if (!asset) return reject(res, 404, 'File not found.');
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.setHeader('Allow', 'GET, HEAD');
      return reject(res, 405, 'Use GET or HEAD.');
    }
    const [url, type] = asset;
    const data = await readFile(url);
    res.writeHead(200, {'Content-Type': type, 'Content-Length': data.length});
    return res.end(req.method === 'HEAD' ? undefined : data);
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return reject(res, 405, 'Use POST.');
  }
  if (from !== origin) return reject(res, 403, 'Use the local Ficdrop page.');
  if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type'] || '')) {
    return reject(res, 415, 'Expected a JSON request.');
  }
  if (Number(req.headers['content-length']) > maxBody) return reject(res, 413, 'Request too large.');
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({destroyOnReturn: false})) {
    size += chunk.length;
    if (size > maxBody) return reject(res, 413, 'Request too large.');
    chunks.push(chunk);
  }
  let input;
  try {
    input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return reject(res, 400, 'Invalid JSON.');
  }
  // Only the tab opened with this launch's private fragment can control the
  // separate browser or use it to request a members-only work.
  const authorized = !!key && req.headers['x-ficdrop-session'] === key;
  if (path === '/api/session') {
    if (!authorized) return reject(res, 403, 'Open the full address printed by the Ficdrop launcher.');
    if (input?.action === 'open') {
      if (traffic.pause?.until > Date.now()) return waitResponse(res, traffic.pause);
      try {
        await session.open();
      } catch (error) {
        if (error.status === 429) {
          traffic.pause = retryWindow(error.retryAfter);
          return waitResponse(res, traffic.pause);
        }
        return reject(res, 503, 'Couldn’t open AO3. Check your connection and make sure Chrome or Edge is installed.');
      }
    } else if (input?.action === 'close') {
      await session.close();
    } else if (input?.action !== 'status') {
      return reject(res, 400, 'Unknown session action.');
    }
    res.writeHead(200, {'Content-Type': 'application/json'});
    return res.end(JSON.stringify({open: !!session.load}));
  }
  const id = input?.id;
  if (typeof id !== 'string' || !/^[1-9]\d{0,17}$/.test(id)) return reject(res, 400, 'Enter a valid work ID.');
  const signed = authorized && session.load;
  const opened = signed ? await session.readOpen(id) : null;
  // An already loaded work never requests AO3, even during a pause. New
  // requests share one cooldown across all tabs and both login states.
  if (!opened && traffic.pause?.until > Date.now()) return waitResponse(res, traffic.pause);
  if (!opened && input?.openOnly === true) return reject(res, 409, 'No complete work tab is open.');
  if (!opened && traffic.pending) return reject(res, 409, 'A work is already loading. Please wait.');
  if (!opened) traffic.pending = true;
  let result;
  try {
    result = await fetchWork(id, opened ? () => opened : signed || load, input?.confirmed === true);
    if (result.status === 429) {
      traffic.pause = retryWindow(result.headers.get('retry-after'));
      return waitResponse(res, traffic.pause);
    }
  } finally {
    if (!opened) traffic.pending = false;
  }
  res.writeHead(result.status, {'Content-Type': result.headers.get('content-type')});
  await pipeline(result.body, res);
}

// The optional fetch implementation lets tests run without contacting AO3.
export function createServer(load = guestWorkLoader(), {key = randomUUID(), session = createSession()} = {}) {
  const traffic = {pending: false, pause: null};
  const server = httpServer({requestTimeout: 15000, headersTimeout: 10000}, (req, res) => {
    handle(req, res, load, session, key, traffic).catch(() => {
      if (res.headersSent) res.destroy();
      else reject(res, 500, 'Couldn’t load Ficdrop. Check that both local and web were extracted.');
    });
  });
  server.once('close', () => { void session.close(); });
  return server;
}

function openBrowser(url) {
  const [command, ...args] = process.platform === 'darwin' ? ['/usr/bin/open', url]
    : process.platform === 'win32' ? ['rundll32.exe', 'url.dll,FileProtocolHandler', url]
    : ['xdg-open', url];
  const child = spawn(command, args, {stdio: 'ignore', detached: true, windowsHide: true});
  const fallback = () => console.log('Open the address above in your browser.');
  child.once('error', fallback);
  child.once('exit', code => { if (code) fallback(); });
  child.unref();
}

if (process.argv[1] && existsSync(process.argv[1]) && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (Number(process.versions.node.split('.')[0]) < 22) {
    console.error('Please install Node.js 22 or newer from https://nodejs.org/');
    process.exit(1);
  }
  const key = randomUUID();
  const session = createSession();
  const server = createServer(undefined, {key, session});
  server.on('error', () => {
    console.error('Couldn’t start the local server. Check whether local connections are allowed.');
    process.exitCode = 1;
  });
  server.listen(0, host, () => {
    const url = 'http://' + host + ':' + server.address().port + '/#' + key;
    console.log('Open Ficdrop using this private address (do not share it)\n' + url);
    console.log('Keep this window open while using Ficdrop. Press Ctrl+C here to stop.');
    if (!process.argv.includes('--no-open')) openBrowser(url);
  });
  async function shutdown() {
    await session.close();
    server.close();
    server.closeAllConnections();
  }
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}
