// Never attach the parsed document to the extension page. The reader copies
// only selected text, formatting and links into a new EPUB.
export function parsePage(html, dom) {
  const { Document, DOMParser } = dom.defaultView;
  if (typeof Document.parseHTML === 'function') {
    // Preserve AO3's id, class and language attributes used for chapter matching.
    return Document.parseHTML(html, {
      sanitizer: {removeElements: ['script', 'style', 'iframe', 'object', 'embed', 'base']}
    });
  }
  // Older Firefox releases use an inert document. The extension CSP also
  // forbids external images, styles and all frames.
  return new DOMParser().parseFromString(html, 'text/html');
}
