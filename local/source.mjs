// This client replaces the public-only web client in the local build.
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
document.getElementById('how-download').textContent = 'Your computer requests the entire work from AO3 and makes the EPUB locally. For members-only works, choose Sign in on AO3. Use the separate window to sign in, keep it open and return here to download. Close that window to end the session.';

let active = false;
let busy = false;
function render(open) {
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
    const res = await fetch('/api/session', {
      method: 'POST', headers, body: JSON.stringify({ action }), signal: AbortSignal.timeout(65000)
    });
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
  const response = await fetch('/api/work', {
    method: 'POST', headers, body: JSON.stringify(confirmed === true ? { id, confirmed: true } : { id }),
    signal: AbortSignal.timeout(26000)
  });
  if (!response.ok) {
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
