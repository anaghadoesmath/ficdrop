import { parseWork, linksFor } from './work.mjs';
import { ContentWarning, readWork } from './extract.mjs';
import { makeEpub, fileName } from './epub.mjs';
import { requestWork, sessionHint, usesBrowserSession } from './source.mjs';

const element = id => document.getElementById(id);
const form = element('converter');
const field = element('work');
const message = element('message');
const requested = element('requested');
const paste = element('paste');
const clear = element('clear');
const file = element('file');
const rescue = element('rescue');
const history = element('history');
const recent = [];
const warning = element('warning');
let awaitingConfirmation = null;
let retryTimer;
let readyId = null;
if (usesBrowserSession) {
  element('member-tip').hidden = false;
  element('how-download').textContent = 'Choose Download EPUB to request the entire work directly from AO3 using your session in this browser. You can also open Ficdrop while viewing a fic to fill in its link. The book is created on this device.';
  element('help').querySelector('.fineprint').before(element('imports'));
  const id = new URLSearchParams(location.search).get('work');
  if (id && parseWork(id).id === id) field.value = linksFor(id).work;
}
const smallScreen = matchMedia('(max-width: 480px)');
const example = field.placeholder;
function resizeHint() {
  field.placeholder = smallScreen.matches ? 'AO3 link or work ID' : example;
}
smallScreen.addEventListener('change', resizeHint);
resizeHint();

function showMessage(text, invalid = false) {
  message.textContent = text;
  message.hidden = !text;
  field.setAttribute('aria-invalid', String(invalid));
}

function onEdit() {
  clearTimeout(retryTimer);
  readyId = null;
  if (!field.disabled) element('cta').textContent = 'Download EPUB';
  awaitingConfirmation = null;
  if (warning.open) warning.close();
  paste.hidden = !!field.value;
  clear.hidden = !field.value;
  requested.hidden = true;
  rescue.hidden = true;
  showMessage('');
}

field.addEventListener('input', onEdit);
clear.addEventListener('click', () => {
  field.value = '';
  onEdit();
  field.focus();
});

paste.addEventListener('click', async () => {
  try {
    const value = (await navigator.clipboard.readText()).trim();
    if (field.value) return;
    if (!value || /[\r\n]/.test(value)) {
      showMessage('Copy one link or use Paste entire work for a full page.');
    } else {
      field.value = value;
      onEdit();
      const {error} = parseWork(value);
      if (error) showMessage(error, true);
    }
  } catch {
    showMessage('Clipboard access is off. Paste your link directly into the field.');
  }
  field.focus();
});

function setBusy(label) {
  for (const control of document.querySelectorAll('.window button, .window input')) {
    control.disabled = !!label;
  }
  form.setAttribute('aria-busy', String(!!label));
  element('cta').textContent = label || (readyId ? 'Save EPUB again' : 'Download EPUB');
}

function saveBook(book) {
  const bytes = makeEpub(book);
  const file = new Blob([bytes], {type: 'application/epub+zip'});
  const url = URL.createObjectURL(file);
  const name = fileName(book);
  recent.unshift({url, name, title: book.title, source: book.source});
  if (recent.length > 5) URL.revokeObjectURL(recent.pop().url);
  const count = book.chapters.length;
  element('ready').textContent = book.title + ' is ready';
  element('details').textContent = count + (count === 1 ? ' chapter' : ' chapters');
  const previous = element('again');
  const link = document.createElement('a');
  link.id = 'again';
  link.textContent = previous.textContent;
  link.href = url;
  previous.replaceWith(link);
  link.download = name;
  requested.hidden = false;
  link.click();
}

async function convert(getHtml, id, confirmed = false) {
  if (field.disabled) return;
  onEdit();
  setBusy(id ? 'Fetching work…' : 'Reading HTML…');
  try {
    const html = await getHtml();
    if (html.length > 48 * 1024 * 1024) throw new Error('Choose a work under 48 MB.');
    setBusy('Creating EPUB…');
    await new Promise(resolve => setTimeout(resolve, 20));
    const book = readWork(html, id);
    if (!id) {
      field.value = book.source;
      onEdit();
    }
    saveBook(book);
    readyId = id || null;
  } catch (err) {
    if (err.retryAt) {
      const reminder = recent.length ? ' History can save your recent EPUBs again.' : '';
      showMessage(err.message + reminder);
      // Never issue an automatic retry. Only update the text once the pause ends.
      const refresh = () => {
        const delay = err.retryAt - Date.now();
        if (delay > 0) retryTimer = setTimeout(refresh, Math.min(delay, 3600000));
        else showMessage('The pause has ended. Choose Download EPUB to try again.');
      };
      refresh();
      return;
    }
    if (id && err instanceof ContentWarning && !confirmed) {
      awaitingConfirmation = id;
      element('warning-link').href = linksFor(id).entire;
      warning.showModal();
      return;
    }
    const reason = err instanceof ContentWarning && confirmed
      ? 'AO3 still shows a warning. Open the work on AO3 to check its availability.'
      : err instanceof TypeError ? 'Couldn’t load the work. Check your connection and try again.' : err.message;
    showMessage(reason);
    if (id) {
      element('fallback').href = linksFor(id).entire;
      element('session-hint').textContent = sessionHint;
      element('session-hint').hidden = !err.requiresLogin && !/sign.in|login page/i.test(reason);
      rescue.hidden = false;
    }
  } finally {
    setBusy('');
  }
}

function downloadById(id, confirmed = false) {
  return convert(() => requestWork(id, confirmed), id, confirmed);
}

// Consent is scoped to this work and this attempt. Editing, Escape and Cancel
// all discard it. No setting, cookie or choice is saved by Ficdrop.
warning.addEventListener('cancel', () => { awaitingConfirmation = null; });
element('cancel').addEventListener('click', () => {
  awaitingConfirmation = null;
  warning.close();
  field.focus();
});
element('proceed').addEventListener('click', () => {
  const id = awaitingConfirmation;
  awaitingConfirmation = null;
  warning.close();
  if (id && parseWork(field.value).id === id) downloadById(id, true);
});

form.addEventListener('submit', event => {
  event.preventDefault();
  const {id, error} = parseWork(field.value);
  if (error) {
    showMessage(error, true);
    field.focus();
    return;
  }
  if (id === readyId && !requested.hidden) {
    element('again').click();
    return;
  }
  downloadById(id);
});

element('import').addEventListener('click', () => {
  if (element('help').open) element('help').close();
  file.click();
});
file.addEventListener('change', () => {
  const selected = file.files[0];
  file.value = '';
  if (!selected) return;
  if (selected.size > 48 * 1024 * 1024) return showMessage('Choose an HTML file under 48 MB.');
  convert(() => selected.text());
});

element('paste-page').addEventListener('click', async () => {
  if (element('help').open) element('help').close();
  try {
    const items = await navigator.clipboard.read();
    const item = items.find(data => data.types.includes('text/html'));
    if (item) return convert(async () => (await item.getType('text/html')).text());
    showMessage('Copy the entire AO3 page with formatting, or import a saved HTML file.');
  } catch {
    field.focus();
    showMessage('Paste the copied page directly into the link field, or import a saved HTML file.');
  }
});
field.addEventListener('paste', event => {
  const html = event.clipboardData?.getData('text/html');
  if (html && /id=["']chapters["']/.test(html)) {
    event.preventDefault();
    convert(() => html);
  }
});

function showHistory() {
  const list = element('recent');
  list.replaceChildren();
  element('empty').hidden = !!recent.length;
  element('clear-history').hidden = !recent.length;
  for (const book of recent) {
    const item = element('entry').content.cloneNode(true);
    const work = item.querySelector('.work');
    const download = item.querySelector('.again');
    work.textContent = book.title;
    if (book.source) {
      work.href = book.source;
      work.target = '_blank';
      work.rel = 'noopener noreferrer';
    }
    download.href = book.url;
    download.download = book.name;
    download.setAttribute('aria-label', 'Download EPUB for ' + book.title);
    list.append(item);
  }
}
element('clear-history').addEventListener('click', () => {
  for (const book of recent) URL.revokeObjectURL(book.url);
  recent.length = 0;
  requested.hidden = true;
  readyId = null;
  element('cta').textContent = 'Download EPUB';
  element('again').removeAttribute('href');
  showHistory();
  history.querySelector('.close').focus();
});
for (const dialog of [element('help'), history]) {
  element('open-' + dialog.id).addEventListener('click', () => {
    if (dialog === history) showHistory();
    dialog.showModal();
    dialog.scrollTop = 0;
  });
  dialog.querySelector('.close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });
}
onEdit();
