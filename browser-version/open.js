import { parseWork } from './work.mjs';

// On a toolbar click, prefill only the work number from the current AO3 tab.
const api = globalThis.browser ?? globalThis.chrome;
function openFicdrop(tab) {
  const {id} = parseWork(tab.url || '');
  const url = new URL(api.runtime.getURL('index.html'));
  if (id) url.searchParams.set('work', id);
  return api.tabs.create({url: url.href});
}
api.action.onClicked.addListener(openFicdrop);

// Give a first-time user a ready-to-use form without asking for any work.
api.runtime.onInstalled?.addListener(({reason}) => {
  if (reason === 'install') return openFicdrop({});
});
