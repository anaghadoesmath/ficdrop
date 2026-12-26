import { zipSync, strToU8 } from './fflate.mjs';

export function escapeXml(value) {
  return String(value).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&apos;');
}

const css = `body{margin:5%;line-height:1.52;overflow-wrap:break-word}
h1,h2,h3{line-height:1.25;page-break-after:avoid} h1{font-size:1.55em} h2{font-size:1.25em}
p{margin:.75em 0}blockquote{margin:1em 5%}pre{white-space:pre-wrap}
hr{width:28%;margin:1.8em auto;border:0;border-top:1px solid}
.notes{font-size:.9em;border-left:.15em solid;padding-left:1em;margin:1.6em 0}
.title{text-align:center;margin:20% auto 10%}.title h1{font-size:2em;margin-bottom:.3em}
.author{font-size:1.18em;font-style:italic}nav li{margin:.5em 0}
.center{text-align:center}.right{text-align:right}.justify{text-align:justify}`;

const x = escapeXml;
const xml = '<?xml version="1.0" encoding="UTF-8"?>';

// EPUB 3 with a legacy NCX for older readers. Store the MIME entry first,
// uncompressed and without a ZIP extra field as required by OCF.
export function makeEpub(book) {
  if (!book.chapters.length) throw new Error('No chapters to save.');
  const { title, author, lang, source, preface, chapters } = book;
  const identifier = source || 'urn:uuid:' + crypto.randomUUID();
  const modified = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const page = (heading, body) => `${xml}
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${x(lang)}" xml:lang="${x(lang)}">
<head><title>${x(heading)}</title><link rel="stylesheet" href="style.css" type="text/css"/></head>
<body>${body}</body></html>`;

  const files = {
    mimetype: [strToU8('application/epub+zip'), {level: 0}],
    'META-INF/container.xml': strToU8(`${xml}
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles><rootfile full-path="EPUB/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`),
    'EPUB/style.css': strToU8(css)
  };
  const pages = [
    {name: 'title', title, body: `<div class="title"><h1>${x(title)}</h1><p class="author">${x(author)}</p>
      ${source ? `<p><a href="${x(source)}">Archive of Our Own</a></p>` : ''}</div>${preface}`},
    ...chapters.map((chapter, i) => ({
      name: 'ch' + (i + 1), title: chapter.title,
      body: `<h1>${x(chapter.title)}</h1>${chapter.body}`
    }))
  ];
  for (const entry of pages) files['EPUB/' + entry.name + '.xhtml'] = strToU8(page(entry.title, entry.body));

  const items = pages.map(p => `<li><a href="${p.name}.xhtml">${x(p.title)}</a></li>`).join('');
  files['EPUB/nav.xhtml'] = strToU8(page('Contents',
    `<nav epub:type="toc" id="toc"><h1>Contents</h1><ol>${items}</ol></nav>`));
  files['EPUB/toc.ncx'] = strToU8(`${xml}
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
<head><meta name="dtb:uid" content="${x(identifier)}"/><meta name="dtb:depth" content="1"/>
<meta name="dtb:totalPageCount" content="0"/><meta name="dtb:maxPageNumber" content="0"/></head>
<docTitle><text>${x(title)}</text></docTitle><navMap>${pages.map((p, i) =>
    `<navPoint id="${p.name}" playOrder="${i + 1}"><navLabel><text>${x(p.title)}</text></navLabel><content src="${p.name}.xhtml"/></navPoint>`
  ).join('')}</navMap></ncx>`);
  files['EPUB/content.opf'] = strToU8(`${xml}
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="uid">${x(identifier)}</dc:identifier>
<dc:title>${x(title)}</dc:title><dc:creator>${x(author)}</dc:creator>
<dc:language>${x(lang)}</dc:language>${source ? `<dc:source>${x(source)}</dc:source>` : ''}
<meta property="dcterms:modified">${modified}</meta></metadata>
<manifest>
<item id="nav" href="nav.xhtml" properties="nav" media-type="application/xhtml+xml"/>
<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
<item id="css" href="style.css" media-type="text/css"/>
${pages.map(p => `<item id="${p.name}" href="${p.name}.xhtml" media-type="application/xhtml+xml"/>`).join('')}
</manifest>
<spine toc="ncx">${pages.map(p => `<itemref idref="${p.name}"/>`).join('')}</spine>
</package>`);
  return zipSync(files, {level: 5});
}

export function fileName(book) {
  const clean = text => Array.from(text.replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim());
  const name = clean(book.title).slice(0, 68).join('') + ' - ' + clean(book.author).slice(0, 35).join('');
  let short = '';
  for (const c of name) {
    if (strToU8(short + c).length > 215) break;
    short += c;
  }
  return short.trim().replace(/^\.+/, '') + '.epub';
}
