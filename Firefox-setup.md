# Ficdrop for Firefox

Ficdrop runs in desktop Firefox 142 or newer. The Firefox extension works independently of Cloudflare and ChatGPT. Choose **ficdrop-firefox.zip** for Firefox. The Cloudflare ZIP is a separate website.

## Use it now

1. Enter `about:debugging#/runtime/this-firefox` in the address bar.
2. Click **Load Temporary Add-on** and select **ficdrop-firefox.zip**. If you already unzipped it, choose `manifest.json` in the **Ficdrop-Firefox** folder.
3. Ficdrop opens in a tab. For members-only works, sign in on [AO3](https://archiveofourown.org/) in a regular tab in the same Firefox profile.
4. Paste a work or chapter link, then click **Download EPUB**. If you see a content warning, review it and decide whether to continue.

To reopen Ficdrop, choose its book icon in the Extensions menu. If an AO3 fic is open in the current tab, the extension fills in its link automatically.

A [temporary add-on](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/) is removed when Firefox restarts. Repeat steps 1 and 2 or install a signed copy.

## Keep it installed after restarting

Mozilla requires a signature for permanent installation in standard Firefox. This package is unsigned. For [self-distribution](https://extensionworkshop.com/documentation/publish/submitting-an-add-on/#self-distribution), you can request a signed copy without a public listing.

1. Sign in to the [Mozilla Add-ons Developer Hub](https://addons.mozilla.org/developers/addon/submit/). Select **On your own** as the distribution channel.
2. Upload **ficdrop-firefox.zip** for Mozilla to validate and review. Follow the prompts. This sends Mozilla the extension files.
3. Once approved, download the signed `.xpi` from the Developer Hub. In Firefox, open `about:addons`, click the gear and choose **Install Add-on From File**. Choose the signed file.

## Access and privacy

The extension requests site access only for `https://archiveofourown.org/*`. If you disabled it, check **Ficdrop → Permissions** in `about:addons`. If a work still asks for a login, check the link in a normal tab. A private window or a separate Firefox container can have a different session.

The [Firefox data disclosure](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/) covers the work URL and the request Firefox sends to AO3, including any AO3 session cookies. Ficdrop has no cookie-reading permission, password form, analytics or remote conversion service. AO3 receives the work number when you request a download and the content confirmation if you choose to proceed. Chapter text and EPUB files are processed locally. Closing or reloading the tab clears Ficdrop's in-memory history. Files already saved to disk remain there.

## Rebuild locally

From the repository root, run `python3 -B build-firefox.py`. The ZIP bundles readable JavaScript, HTML, CSS, original interface artwork, Nunito and fflate with license notices. It contains no test profile, account data or server code. The Firefox-specific files live in `browser-version/firefox/`. The reader and EPUB generator are shared with the site in `web/public/`.
