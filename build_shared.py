"""The common, explicit list of files that can ship in Ficdrop."""
from pathlib import Path

root = Path(__file__).resolve().parent
web = root / "web"
assets = (
    "app.mjs", "work.mjs", "source.mjs", "document.mjs", "extract.mjs", "epub.mjs", "limits.mjs",
    "fflate.mjs", "style.css", "book.svg", "ficdrop.svg", "twilight.png",
    "portrait.png", "nunito.woff2", "Nunito-LICENSE.txt", "fflate-LICENSE.txt",
)
