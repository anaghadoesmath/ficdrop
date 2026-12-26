"""Bundle Ficdrop and its local browser driver, without any personal browser profile."""
import json
from zipfile import ZIP_DEFLATED, ZipFile

from build_shared import assets, root, web

local = root / "local"
driver = local / "node_modules/playwright-core"
lock = json.loads((local / "package-lock.json").read_text())
version = lock["packages"]["node_modules/playwright-core"]["version"]
if not (driver / "package.json").is_file() or json.loads((driver / "package.json").read_text())["version"] != version:
    raise SystemExit("Run npm ci --prefix local --ignore-scripts before packaging.")

archive = root / "ficdrop-local.zip"
with ZipFile(archive, "w", ZIP_DEFLATED, compresslevel=9) as files:
    for name in ("Start.command", "Start.cmd", "README.md"):
        files.write(local / name, name)
    for name in ("server.mjs", "session.mjs", "source.mjs", "package.json", "package-lock.json"):
        files.write(local / name, "local/" + name)
    for name in ("app/downloader.html", "app/api/work/fetch-work.mjs"):
        files.write(web / name, "web/" + name)
    for name in assets:
        if name != "source.mjs":
            files.write(web / "public" / name, "web/public/" + name)
    # Only files from the locked library package. Never include browser profiles.
    entries = ("LICENSE", "NOTICE", "ThirdPartyNotices.txt", "README.md", "browsers.json",
               "index.js", "index.mjs", "package.json", "index.d.ts", "lib", "types", "bin", "cli.js")
    for name in entries:
        path = driver / name
        for entry in (sorted(path.rglob("*")) if path.is_dir() else [path]):
            if entry.is_file() and not entry.is_symlink() and not entry.name.startswith("."):
                files.write(entry, entry.relative_to(root).as_posix())

with ZipFile(archive) as files:
    assert files.testzip() is None
    assert files.getinfo("Start.command").external_attr >> 16 & 0o111
    assert "local/node_modules/playwright-core/LICENSE" in files.namelist()
    assert not any(s.endswith((".epub", ".env")) for s in files.namelist())
print(f"{archive.name} is ready ({archive.stat().st_size:,} bytes).")
