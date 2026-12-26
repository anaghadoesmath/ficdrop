// Retry-After can be an HTTP date or a delay in seconds. The local pause is
// a courtesy when the response gives no timing information, not an AO3 reset time.
const fallbackMs = 120000;
const storageKey = 'ficdrop-rate-limit-v1';

export function retryWindow(header, now = Date.now()) {
  const value = header?.trim() || '';
  const until = /^\d+$/.test(value) ? now + Number(value) * 1000 :
    /GMT$/i.test(value) ? Date.parse(value) : NaN;
  if (until > now && until <= 8640000000000000) return {until, specified: true};
  return {until: now + fallbackMs, specified: false};
}

function limited({until, specified}) {
  const when = new Date(until).toLocaleTimeString([], {hour: 'numeric', minute: '2-digit', second: '2-digit'});
  const message = specified
    ? 'AO3 asked Ficdrop to wait. Try again after ' + when + '.'
    : 'AO3 limited this request without giving a reset time. Ficdrop will pause until ' + when + '.';
  return Object.assign(new Error(message), {retryAt: until});
}

// Tabs on the same origin share only a timestamp. Never store work IDs here.
let memory;
export function currentLimit(now = Date.now()) {
  try {
    const stored = JSON.parse(globalThis.localStorage?.getItem(storageKey) || 'null');
    if (Number.isFinite(stored?.until) && stored.until > (memory?.until || 0)) memory = stored;
  } catch { /* Storage may be disabled. */ }
  if (memory?.until > now) return limited(memory);
  return null;
}

export function rememberLimit(response, now = Date.now()) {
  const next = retryWindow(response.headers.get('Retry-After'), now);
  if (response.headers.get('X-Ficdrop-Wait') === 'suggested') next.specified = false;
  const previous = currentLimit(now);
  if (previous?.retryAt > next.until) return previous;
  memory = next;
  try { globalThis.localStorage?.setItem(storageKey, JSON.stringify(next)); } catch { /* Use memory. */ }
  return limited(next);
}
