# Ficdrop

Turn an [Archive of Our Own](https://archiveofourown.org/) work or chapter link into an EPUB. Ficdrop reads the entire work and builds the book locally in your browser, so it can work when AO3’s EPUB download service is unavailable.

[**Download for your computer**](./ficdrop-local.zip?raw=true) · [**Firefox**](./ficdrop-firefox.zip?raw=true) · [**Chrome**](./ficdrop-chrome.zip?raw=true) · [**Cloudflare Pages**](./ficdrop-cloudflare-no-routes.zip?raw=true)

![Ficdrop local version with the AO3 link field, Download EPUB and Sign in on AO3 buttons](docs/ficdrop.png)

## Choose a version

| Version | Members-only links | How to start |
| --- | --- | --- |
| [Local app](./ficdrop-local.zip?raw=true) | Sign in once per session in a separate Chrome or Edge window | Extract the ZIP. On Mac double-click **Start.command**. On Windows use **Start.cmd**. Requires Node.js 22 or newer. [Local instructions](local/README.md) |
| [Firefox](./ficdrop-firefox.zip?raw=true) | Uses the AO3 session in the same Firefox profile | Open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on** and select the ZIP. This unsigned copy lasts until restart. [Signing and setup](Firefox-setup.md) |
| [Chrome](./ficdrop-chrome.zip?raw=true) | Uses the AO3 session in the same Chrome profile | Unzip, open `chrome://extensions`, enable **Developer mode** and choose **Load unpacked**. [Chrome instructions](browser-version/INSTALL.txt) |
| [Cloudflare Pages](./ficdrop-cloudflare-no-routes.zip?raw=true) | Public links only | Use Pages Direct Upload. The [optional routes version](./ficdrop-cloudflare.zip?raw=true) limits the Worker to API calls. [Cloudflare instructions](Cloudflare-setup.md) |

The files linked above are ready to use. If GitHub opens the file preview, choose **Download raw file**. GitHub’s **Code → Download ZIP** contains the entire source repository.

## Save a fic

1. Paste a work link, a chapter link containing the work ID, or the numeric ID. In a browser extension you can also open Ficdrop from a work tab to fill in the link.
2. Choose **Download EPUB**. If AO3 displays a content warning, you can confirm it for this attempt or cancel.
3. Open the saved file in your ebook reader. **History** lets you download the last five books again until you clear the list, reload or close the tab.

For a members-only work you must have permission to read it on AO3. In the local app, click **Sign in on AO3**, sign in on the official site in the new window and leave that window open. Return to Ficdrop to download. Click **End session** when finished.

Books include chapter navigation, author, summaries, notes and basic formatting. External illustrations appear as links. You can also import an existing AO3 HTML file.

The local app briefly opens a browser window to load public works. If AO3 rate-limits a request, Ficdrop shows the retry time and pauses new requests. When AO3 supplies no retry time, the app waits two minutes. There are no automatic retries. **Save EPUB again** and **History** save existing downloads without contacting AO3. You can also reuse a complete work already open in the local app’s AO3 sign-in window.

## Privacy

The extensions and local app request works directly from AO3. The Cloudflare version sends the work number and any confirmation to its Pages Worker for the public request. No ChatGPT account is needed. Ficdrop does not ask for passwords or copied cookies. Downloads remain on your device. Treat the local launcher address as private.

## Source and tests

The shared interface and EPUB converter live under [web](web/). [browser-version](browser-version/) holds extension-specific code. [local](local/) contains the loopback server, sign-in window and launchers. The Cloudflare builder packages the API and static files for Pages.

To run from a clone, use Node.js 22 or newer and run these commands at the root.

```sh
npm ci --prefix local --ignore-scripts
node local/server.mjs
```

To run the tests and rebuild all downloads, use Node.js and Python 3.9 or newer. The local build uses the locked dependency installed above. Tests use simulated works and sessions.

```sh
node --test web/test/*.test.mjs local/*.test.mjs
python3 -B build-local.py
python3 -B build-firefox.py
python3 -B build-chrome.py
python3 -B build-cloudflare.py --no-routes
python3 -B build-cloudflare.py
```

The extension packages contain readable JavaScript and the [fflate 0.7.4 browser module](https://github.com/101arrowz/fflate/tree/v0.7.4) from the official [npm package](https://www.npmjs.com/package/fflate/v/0.7.4). See the [fflate license](web/public/fflate-LICENSE.txt) and [Nunito license](web/public/Nunito-LICENSE.txt). The local ZIP includes [Playwright](https://github.com/microsoft/playwright) with its license and notices.

Ficdrop is independent of AO3 and the Organization for Transformative Works.
