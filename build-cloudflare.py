"""Create a Cloudflare Pages Direct Upload ZIP from the local Ficdrop app."""

from argparse import ArgumentParser
from zipfile import ZIP_DEFLATED, ZipFile
from build_shared import assets, root, web as source

parser = ArgumentParser(description=__doc__)
parser.add_argument("--no-routes", action="store_true", help="Use the default Pages routing for all requests.")
options = parser.parse_args()
archive = root / ("ficdrop-cloudflare-no-routes.zip" if options.no_routes else "ficdrop-cloudflare.zip")

worker = (source / "app/api/work/fetch-work.mjs").read_text()
worker = worker.replace("export async function fetchWork(", "async function fetchWork(")
worker += """
// Cloudflare Pages supplies the ASSETS binding. This module is self-contained.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    if (url.pathname !== '/api/work') return error(404, 'Unknown endpoint.');
    if (request.method !== 'POST') {
      return Response.json({error: 'Submit a work ID with POST.'}, {
        status: 405, headers: {...headers, Allow: 'POST'}
      });
    }
    const origin = request.headers.get('Origin');
    if (origin && origin !== url.origin) return error(403, 'Use the form on this site.');
    const type = request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
    if (type !== 'application/json') return error(415, 'Expected a JSON work ID.');

    // Accept a work ID and an optional explicit content confirmation.
    if (!request.body) return error(400, 'Enter a work ID.');
    let data;
    try {
      const reader = request.body.getReader();
      const decoder = new TextDecoder();
      let raw = '';
      let size = 0;
      for (;;) {
        const {done, value} = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 1024) {
          await reader.cancel();
          return error(413, 'Only a work ID is accepted.');
        }
        raw += decoder.decode(value, {stream: true});
      }
      data = JSON.parse(raw + decoder.decode());
    } catch {
      return error(400, 'Invalid JSON.');
    }
    return fetchWork(data?.id, fetch, data?.confirmed === true);
  }
};
"""

headers = """/*
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  Content-Security-Policy: default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'
  X-Robots-Tag: noindex
"""
routes = '{"version":1,"include":["/api/*"],"exclude":[]}\n'

with ZipFile(archive, "w", compression=ZIP_DEFLATED, compresslevel=9) as files:
    files.write(source / "app/downloader.html", "index.html")
    for name in assets:
        files.write(source / "public" / name, name)
    files.writestr("_worker.js", worker)
    if not options.no_routes:
        files.writestr("_routes.json", routes)
    files.writestr("_headers", headers)
    files.writestr("404.html", '<!doctype html><title>Ficdrop</title><h1>Page not found</h1><a href="/">Open Ficdrop</a>\n')

with ZipFile(archive) as files:
    assert files.testzip() is None
    for name in files.namelist():
        assert "/" not in name
        data = files.read(name).lower()
        # Artwork retains the generator's provenance. Check executable files
        # for hosting dependencies and all files for project or local identifiers.
        # AO3's /users/login is a legitimate path in the login-page selector.
        if name == "extract.mjs":
            data = data.replace(b'form[action*="/users/login"]', b"")
        checks = [b"appgprj_", b".chatgpt.site", b"localhost:", b"127.0.0.1:", b"/users/"]
        if not name.endswith(".png"):
            checks += [b"chatgpt", b"openai"]
        for forbidden in checks:
            assert forbidden not in data, f"Unexpected host reference in {name}"
print(f"{archive.name} is ready ({archive.stat().st_size:,} bytes).")
