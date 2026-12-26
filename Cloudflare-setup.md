# Host Ficdrop on Cloudflare Pages

Use **ficdrop-cloudflare-no-routes.zip** to avoid the experimental routing notice. It contains the editable HTML, CSS, JavaScript, artwork, fonts, licenses and server code. It needs no build command, Git repository, API key, database, or ChatGPT sign-in.

**Already have a Pages project?** Open the project, choose **Create a new deployment**, select **Production** and upload the updated ZIP. Open the production URL and reload the page.

## Deploy from the dashboard

1. Sign in and open [Create a Cloudflare Pages project](https://dash.cloudflare.com/?to=/:account/workers-and-pages/create/pages). This skips the Workers menu with **Upload your static files**. If the dashboard returns you to the account overview, open your Workers & Pages URL and replace the part after your account ID with `/workers-and-pages/create/pages`.
2. Find **Drag and drop your files** and choose **Get started**.
3. Pick a project name and drop **ficdrop-cloudflare-no-routes.zip** into the uploader. Keep the ZIP intact. If your browser unpacked it, select the folder containing `index.html` and `_worker.js` together.
4. Choose **Deploy site**. Open the resulting `pages.dev` URL and try a public AO3 work link.

Use the [Pages Direct Upload workflow](https://developers.cloudflare.com/pages/get-started/direct-upload/#drag-and-drop). It supports the included [server module](https://developers.cloudflare.com/pages/functions/advanced-mode/) that handles requests to `/api/work`. A static-only host can’t run this module.

## If Cloudflare mentions experimental routing

The optional **ficdrop-cloudflare.zip** includes `_routes.json`. This limits the server code to `/api/*` so loading static files does not consume Functions requests. The recommended **ficdrop-cloudflare-no-routes.zip** uses [Cloudflare’s default routing](https://developers.cloudflare.com/pages/functions/routing/#functions-invocation-routes) and every request goes through the Worker.

## Download from a link

Paste one AO3 work or chapter link and select **Download EPUB**. Ficdrop requests the entire work. If AO3 shows a content warning, review it and choose **Continue & download** or **Cancel**. The choice applies only to the current attempt.

Members-only works require access through your AO3 account. The Pages server can't use your browser's AO3 session. For those links, use the extension in your browser.

- **Firefox** — Open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on** and select **ficdrop-firefox.zip**. This lasts until you restart Firefox. See [Firefox setup and signing](Firefox-setup.md).
- **Chrome** — Extract **ficdrop-chrome.zip** into a permanent folder, go to `chrome://extensions`, enable **Developer mode**, choose **Load unpacked** and select the folder containing `manifest.json`. See [Chrome’s installation guide](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked).

Sign in on AO3 in that browser profile. Open Ficdrop from the Extensions menu and paste the link, or click Ficdrop while viewing a work to fill the link automatically. Choose **Download EPUB**. The extension makes its request directly to AO3. Browser cookie settings may affect access.

## Privacy and access

Anyone with the deployed URL can use the app by default. For personal use, follow [Cloudflare’s instructions for protecting the production and preview domains](https://developers.cloudflare.com/pages/platform/known-issues/#enable-access-on-your-pagesdev-domain). The default preview policy alone leaves the production domain public. Add a separate policy if you use a custom domain.

The web app sends the work number and any explicit confirmation to the Pages server, which requests the public work from AO3. The browser builds the EPUB. The app does not save work content on the server or send anything to ChatGPT. Copies and imported HTML stay in the browser. Download history clears on refresh or tab close. If AO3 rate-limits requests, wait before retrying.

## Edit and update

Unzip a copy to edit. Keep the filenames and the included Cloudflare files (`_worker.js`, `_headers` and `_routes.json` if present). Select the files inside the folder and compress them so `index.html` is at the root of the ZIP. Under your Pages project, select **Create a new deployment** and upload the new ZIP. You can also upload the edited folder directly.

For optional local testing with Node.js installed, run `npx wrangler pages dev .` from the unzipped folder and open the URL printed by Wrangler. You can deploy through the dashboard without installing anything.
