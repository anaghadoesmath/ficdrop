// Only the work number and any explicit content confirmation leave the site.
// Never forward client credentials,
// arbitrary URLs or headers. Do not cache or log reading material.
const headers = {'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff'};
const limit = 24 * 1024 * 1024;

function error(status, message) {
  return Response.json({error: message}, {status, headers});
}

export async function fetchWork(id, load = fetch, confirmed = false) {
  if (typeof id !== 'string' || !/^[1-9]\d{0,17}$/.test(id)) {
    return error(400, 'Enter a valid work ID.');
  }
  const url = 'https://archiveofourown.org/works/' + id + '?view_full_work=true' +
    (confirmed === true ? '&view_adult=true' : '');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 18000);
  try {
    const res = await load(url, {
      signal: controller.signal, redirect: 'manual', credentials: 'omit',
      headers: {Accept: 'text/html', 'User-Agent': 'Ficdrop/1.0 (personal EPUB reader)'}
    });
    if (res.status === 429) {
      const response = error(429, 'AO3 is limiting requests. Please wait before trying again.');
      const wait = res.headers.get('retry-after');
      if (wait && wait.length <= 64) response.headers.set('Retry-After', wait);
      await res.body?.cancel().catch(() => {});
      return response;
    }
    if (res.status === 404) return error(404, 'AO3 couldn’t find this work. Check the link or open it on AO3.');
    const destination = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && destination) {
      const login = new URL(destination, url);
      if (login.origin === 'https://archiveofourown.org' && /^\/(users\/)?login\/?$/.test(login.pathname)) {
        return error(403, 'AO3 requires a sign-in for this work. Ficdrop can’t use your AO3 session.');
      }
    }
    if ((res.status >= 300 && res.status < 400) || [401, 403].includes(res.status)) {
      return error(403, 'AO3 needs you to open this work in your browser.');
    }
    if (!res.ok || !res.body || !res.headers.get('content-type')?.includes('text/html')) {
      return error(502, 'AO3 didn’t return a readable work page.');
    }
    const chunks = [];
    let length = 0;
    const reader = res.body.getReader();
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) {
        await reader.cancel();
        return error(413, 'This work is too large to fetch here. Import a saved page instead.');
      }
      chunks.push(value);
    }
    // Deliver inert text. Never serve third-party markup as HTML on this origin.
    return new Response(new Blob(chunks), {
      headers: {...headers, 'Content-Type': 'text/plain; charset=utf-8'}
    });
  } catch {
    return error(502, 'Ficdrop couldn’t reach AO3. Try importing the page directly.');
  } finally {
    clearTimeout(timeout);
  }
}
