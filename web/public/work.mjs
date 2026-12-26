// Read only the ID. No part of the supplied host, query or fragment is forwarded.
const hosts = new Set(['archiveofourown.org', 'www.archiveofourown.org', 'ao3.org', 'www.ao3.org']);
const idPattern = /^[1-9]\d{0,17}$/;

export function parseWork(value) {
  const input = value.trim();
  if (!input) return {error: 'Paste a work link or enter a work ID first.'};
  if (idPattern.test(input)) return {id: input};

  const invalid = {error: 'Enter an AO3 work or chapter link, or a numeric work ID.'};
  if (/[\s\\]/.test(input)) return invalid;
  let url;
  try {
    url = new URL(/^https?:\/\//i.test(input) ? input : 'https://' + input);
  } catch {
    return invalid;
  }
  if (!hosts.has(url.hostname) || url.username || url.password || url.port) return invalid;
  if (url.pathname.startsWith('/series/')) {
    return {error: 'Open a single work in the series and paste its link here.'};
  }
  if (url.pathname.startsWith('/chapters/')) {
    return {error: 'Use a chapter link that includes /works/ and the work ID.'};
  }
  const match = url.pathname.match(/^\/(?:collections\/[^/]+\/)?works\/(\d+)(?:\/chapters\/[1-9]\d*)?\/?$/)
    || url.pathname.match(/^\/downloads\/(\d+)\/[^/]+\.epub$/i);
  return match && idPattern.test(match[1]) ? {id: match[1]} : invalid;
}

export function linksFor(id) {
  if (!idPattern.test(id)) throw new Error('Invalid work ID');
  const origin = 'https://archiveofourown.org';
  return {
    work: origin + '/works/' + id,
    entire: origin + '/works/' + id + '?view_full_work=true'
  };
}
