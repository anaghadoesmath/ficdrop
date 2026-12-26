import { linksFor } from './work.mjs';
import { currentLimit, rememberLimit } from './limits.mjs';

export const usesBrowserSession = true;
export const sessionHint = 'Sign in on AO3 in a regular tab in this browser profile, then retry the link. A private window or a separate container can have its own sign-in.';

export async function requestWork(id, confirmed = false) {
  const pause = currentLimit();
  if (pause) throw pause;
  // linksFor validates the number. A pasted URL never determines the host.
  const url = new URL(linksFor(id).entire);
  if (confirmed === true) url.searchParams.set('view_adult', 'true');
  if (globalThis.browser?.permissions && !await browser.permissions.contains({origins: [url.origin + '/*']})) {
    throw new Error('Allow access to archiveofourown.org in Firefox’s Add-ons Manager under Ficdrop → Permissions, then try again.');
  }
  const response = await fetch(url.href, {
    credentials: 'include', redirect: 'manual', referrerPolicy: 'no-referrer',
    cache: 'no-store', signal: AbortSignal.timeout(30000),
    headers: {Accept: 'text/html'}
  });
  if (response.type === 'opaqueredirect' || response.status === 401 ||
      (response.status >= 300 && response.status < 400)) {
    const problem = new Error('AO3 redirected the request. Check that you can read this work while signed in.');
    problem.requiresLogin = true;
    throw problem;
  }
  if (response.status === 429) throw rememberLimit(response);
  if (response.status === 404) throw new Error('AO3 couldn’t find this work. Check the link.');
  if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) {
    throw new Error('AO3 didn’t send a work page. Check the link in this browser profile.');
  }
  if (Number(response.headers.get('content-length')) > 48 * 1024 * 1024) {
    throw new Error('Choose a work under 48 MB.');
  }
  return response.text();
}
