# Ficdrop on your computer

Use [Node.js](https://nodejs.org/) 22 or newer. Extract the whole **ficdrop-local.zip** archive. It includes the Playwright library for the AO3 sign-in window. Public links work with your regular browser. For members-only links, have desktop Chrome or Microsoft Edge installed. On Linux, Ficdrop also looks for Chromium.

## Start

- **Mac** — Double-click **Start.command**.
- **Windows** — Double-click **Start.cmd**.
- **Linux** — Open a terminal in the extracted folder and run `node local/server.mjs`.

The terminal command also works on Mac and Windows. If you cloned the GitHub source instead of downloading the local ZIP, run `npm ci --prefix local --ignore-scripts` once first. Launchers live under `local/` in the Git repository.

Ficdrop opens a tab in your default browser. Keep the terminal window open. If a tab doesn't appear, copy the entire private address from the terminal into your browser. Keep this address private. It grants access to your running session on this computer. The address changes every time you start Ficdrop.

## Download a fic

Paste a work or chapter link and click **Download EPUB**. Confirm any content warning you want to proceed past. Ficdrop requests the full work and builds the EPUB on this device. Saved HTML files can also be converted offline.

### Members-only links

1. Click **Sign in on AO3**. Ficdrop opens a separate browser window using a temporary profile.
2. Check that you're on `https://archiveofourown.org/` and sign in there. Your usual browser login is separate. Leave the AO3 window open.
3. Return to the Ficdrop tab, paste a link and click **Download EPUB**. You can download other works you have access to during the same session.
4. Choose **End session** or close the separate AO3 window when done. Press **Ctrl+C** in the terminal to stop Ficdrop.

You must be able to read the work on AO3. If AO3 asks for another verification or your session expires, check the separate window and sign in again. Closing the Ficdrop tab alone leaves the local server running.

## How it works

The server listens on this computer at `127.0.0.1`. The private launcher link authorizes requests to the separate AO3 session. Playwright opens a fresh browser context, and requests for the work use the session that AO3 established in that window. Ficdrop never asks for passwords or copied cookies, exports a login profile, or stores a reading list on its server. Your browser keeps saved downloads. Neither Cloudflare nor a ChatGPT account is needed.
