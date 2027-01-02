# meb

THB/MMK transfer site on Cloudflare (Free plan): a Worker, a D1 database and one Durable Object.

- `public/` the pages. `src/index.js` orders, rates, photos, push sign-ups. `src/auth.js` owner sign-in. `src/hub.js` live rates and push messages.
- Every push to `main` is built and deployed by Cloudflare (Workers Builds, default command `npx wrangler deploy`).
- New table or column: add a file to `migrations/` and run it on the live database before merging.
- The "are you human" box (Cloudflare Turnstile, widget `meb`) guards new orders and the owner's password sign-in. Its public key is in `public/human.js`, its secret is the Worker secret `TURNSTILE_SECRET`. To run locally, put `TURNSTILE_SECRET=1x0000000000000000000000000000000AA` (Cloudflare's always-pass test key) in `.dev.vars`.
- `public/sweetalert2.js` is sweetalert2 11.14.5, unchanged, kept here so no outside server can change what the admin page runs.
- An order can have up to 10 customer slips and 10 payout slips (bank limits split a payment). `slip_path` and `payout_slip_path` hold the names with commas. `public/photos.js` picks and shrinks them for both pages.
- A new order is pushed to the owner at once and again every 30 seconds (10 times) until it is settled. The sound of a push is the phone's own setting; only an open admin page can ring by itself.
- `android/` is the Admin app: admin.html opened by Chrome without its bars, plus a loud alarm-style sound for new orders. `public/.well-known/assetlinks.json` ties the app's signing key to the site. The app keeps its own websocket (`/api/app`) in a foreground service, because Chrome's hand-over does not reach a closed app on every phone. Its key is registered by the signed-in owner's page and only brings the word that an order came. Build: `cd android && MEB_KEYSTORE=… MEB_KEYSTORE_PASS=… gradle :app:assembleRelease`. The key is not in this repo; without it the app cannot be updated.
- Limits: `ratelimits` in `wrangler.jsonc` (per address and minute) for order lookups and everything that writes; stricter ones per action are in `src/`. Use `npm run dev` locally, a bare `wrangler dev` is sent to https.
- Photos are kept in D1 as base64 text. The pages shrink each to about 120 KB. `src/hub.js` deletes an order's photos 7 days after it is done or rejected; the order itself stays. The Free plan holds 500 MB in one database.
- `index.html`, `admin.html` and `sw.js` in the root folder only send visitors of the old GitHub Pages address to the new one.
- Address: https://meb.burmanext.asia only. The workers.dev address is off, because it goes around the request limit set on the Cloudflare zone.
- `public/check.js` checks phone and account numbers (format and made-up patterns); the page and the Worker use the same file.
