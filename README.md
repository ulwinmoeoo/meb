# meb

THB/MMK transfer site on Cloudflare (Free plan): a Worker, a D1 database and one Durable Object.

- `public/` the pages. `src/index.js` orders, rates, photos, push sign-ups. `src/auth.js` owner sign-in. `src/hub.js` live rates and push messages.
- Every push to `main` is built and deployed by Cloudflare (Workers Builds, default command `npx wrangler deploy`).
- New table or column: add a file to `migrations/` and run it on the live database before merging.
- Photos are kept in D1 as base64 text, about 0.5 MB an order. The Free plan holds 500 MB in one database.
- The pages in the root folder are the old site on GitHub Pages and Supabase. They go once the owner has moved.
