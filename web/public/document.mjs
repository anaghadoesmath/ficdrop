export function parsePage(html, dom) {
  // A detached template keeps embedded images, frames and scripts inert.
  const template = dom.createElement('template');
  template.innerHTML = html;
  return template.content;
}
