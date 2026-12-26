import { currentLimit, rememberLimit } from './limits.mjs';

export const usesBrowserSession = false;
export const sessionHint = 'Use the Ficdrop extension for Firefox or Chrome in the profile where you’re signed in to AO3.';

export async function requestWork(id, confirmed) {
  const pause = currentLimit();
  if (pause) throw pause;
  const res = await fetch('/api/work', {
    method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(confirmed === true ? {id, confirmed: true} : {id}),
    signal: AbortSignal.timeout(26000)
  });
  if (res.status === 429) throw rememberLimit(res);
  if (!res.ok) {
    const problem = await res.json().catch(() => null);
    throw new Error(problem?.error || 'Ficdrop couldn’t load the work. Try again later.');
  }
  return res.text();
}
