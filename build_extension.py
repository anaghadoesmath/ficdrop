"""Package a local Ficdrop browser extension without the Cloudflare Worker."""
import json
from zipfile import ZipFile, ZIP_DEFLATED
from build_shared import assets, root, web

extension = root / "browser-version"


def build(browser):
    settings = {"chrome": extension, "firefox": extension / "firefox"}[browser]
    archive = root / f"ficdrop-{browser}.zip"
    with ZipFile(archive, "w", compression=ZIP_DEFLATED, compresslevel=9) as files:
        files.write(web / "app/downloader.html", "index.html")
        for name in assets:
            if name not in ("source.mjs", "document.mjs"):
                files.write(web / "public" / name, name)
        for name in ("source.mjs", "open.js"):
            files.write(extension / name, name)
        for name in ("manifest.json", "INSTALL.txt"):
            files.write(settings / name, name)
        if browser == "firefox":
            files.write(settings / "icon.svg", "icon.svg")
            files.write(settings / "document.mjs", "document.mjs")
        else:
            files.write(web / "public/document.mjs", "document.mjs")
    with ZipFile(archive) as files:
        assert files.testzip() is None
        manifest = json.loads(files.read("manifest.json"))
        assert manifest["host_permissions"] == ["https://archiveofourown.org/*"]
        assert b"/api/work" not in files.read("source.mjs")
        if browser == "firefox":
            assert manifest["background"]["scripts"] == ["open.js"]
            assert manifest["browser_specific_settings"]["gecko"]["id"]
    print(f"{archive.name} is ready ({archive.stat().st_size:,} bytes).")
