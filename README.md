# meb

THB/MMK transfer site on Cloudflare (Free plan): a Worker, a D1 database and one Durable Object.

- `public/` the pages. `src/index.js` orders, rates, photos, push sign-ups. `src/auth.js` owner sign-in. `src/hub.js` live rates and push messages.
- Every push to `main` is built and deployed by Cloudflare (Workers Builds, default command `npx wrangler deploy`).
- New table or column: add a file to `migrations/` and run it on the live database before merging.
- Photos are kept in D1 as base64 text, about 0.5 MB an order. The Free plan holds 500 MB in one database.
- `index.html`, `admin.html` and `sw.js` in the root folder only send visitors of the old GitHub Pages address to the new one.
- Addresses: https://meb.burmanext.asia and https://meb.tonybkk.workers.dev. A browser treats them as two sites: the password and code work on both, but sign-in, fingerprint and notifications are set up once on each.
