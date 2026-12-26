// This client replaces the public-only web client in the local build.
import { currentLimit, rememberLimit } from './limits.mjs';

export const usesBrowserSession = false;
export const sessionHint = 'Sign in using the AO3 window opened by Ficdrop. Leave it open, return here and choose Download EPUB again.';

const keyName = 'ficdrop-local';
const fragment = location.hash.slice(1);
if (/^[0-9a-f-]{36}$/.test(fragment)) {
  sessionStorage.setItem(keyName, fragment);
  history.replaceState(null, '', location.pathname);
}
const key = sessionStorage.getItem(keyName) || '';
const headers = { 'Content-Type': 'application/json', 'X-Ficdrop-Session': key };
const tip = document.getElementById('member-tip');
const status = document.createElement('span');
status.setAttribute('role', 'status');
const toggle = document.createElement('button');
toggle.type = 'button';
toggle.id = 'session-toggle';
toggle.className = 'key';
tip.replaceChildren(status, document.createTextNode(' '), toggle);
tip.hidden = false;
document.getElementById('how-download').textContent = 'Download EPUB briefly opens a browser window for public works. For members-only works, choose Sign in on AO3. Keep that window open and return here to download. If the complete work is already open in that window, Ficdrop can use it without requesting it again.';

let active = false;
let busy = false;
function render(open) {
  if (active !== open) document.getElementById('work').dispatchEvent(new Event('input'));
  active = open;
  status.textContent = open ? 'Keep the AO3 sign-in window open.' : 'Members-only fic?';
  toggle.textContent = open ? 'End session' : 'Sign in on AO3';
}

async function session(action) {
  if (busy || !key) return;
  busy = true;
  if (action !== 'status') {
    toggle.disabled = true;
    status.textContent = action === 'open' ? 'Opening the AO3 sign-in window…' : 'Closing the AO3 window…';
  }
  try {
    const pause = currentLimit();
    if (action === 'open' && pause) throw pause;
    const res = await fetch('/api/session', {
      method: 'POST', headers, body: JSON.stringify({ action }), signal: AbortSignal.timeout(65000)
    });
    if (res.status === 429) throw rememberLimit(res);
    const result = await res.json();
    if (!res.ok) throw new Error(result.error);
    render(result.open);
  } catch (error) {
    status.textContent = error instanceof TypeError ? 'Reopen Ficdrop using the launcher.' : error.message;
  } finally {
    busy = false;
    toggle.disabled = false;
  }
}

toggle.addEventListener('click', () => session(active ? 'close' : 'open'));
render(false);
if (key) {
  void session('status');
  window.addEventListener('focus', () => { if (active) void session('status'); });
  setInterval(() => { if (active && !document.hidden) void session('status'); }, 5000);
} else {
  status.textContent = 'For members-only fics, open the full address printed by the launcher.';
  toggle.hidden = true;
}

export async function requestWork(id, confirmed) {
  const pause = currentLimit();
  if (pause && !active) throw pause;
  const response = await fetch('/api/work', {
    method: 'POST', headers, body: JSON.stringify({ id, confirmed: confirmed === true, openOnly: !!pause }),
    signal: AbortSignal.timeout(26000)
  });
  if (!response.ok) {
    if (pause || response.status === 429) {
      const error = pause || rememberLimit(response);
      if (active) error.message += ' You can still use an Entire Work tab already open in the AO3 window.';
      throw error;
    }
    const problem = await response.json().catch(() => null);
    if (response.status === 403 && /sign-in/.test(problem?.error || '')) {
      const error = new Error('AO3 requires a sign-in for this work.');
      error.requiresLogin = true;
      throw error;
    }
    throw new Error(problem?.error || 'Ficdrop couldn’t load this work.');
  }
  return response.text();
}
