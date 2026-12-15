# DashIT

On-demand IT service calls. Clients order, MSPs and independent technicians accept or send quotes.

Runs on free plans: **Firebase** for logins only, and one **Cloudflare Worker** that serves the site, the API and the database (D1).

```
public/            the website (no build step)
  config.js        Firebase web config. Sign-in stays off until this is filled in
  catalog.js       services, prices and rush fees, used by both the site and the server
  app.js           pages and actions
  firebase-auth.js Firebase's sign-in code, bundled from server/auth-entry.js
server/worker.js   API: who can see and do what
server/auth.js     checks sign-in tokens
migrations/        database tables
test/              server tests: npm test
```

## Set up

Already done: Firebase project `dashit-5e094`, Cloudflare Worker `dashit`, D1 database `dashit`, and the `ADMIN_EMAILS` variable that opens the Admin page (Cloudflare > Workers > dashit > Settings > Variables).

In Firebase, **Authentication > Sign-in method** needs **Email/Password** and **Google** on, and **Authentication > Settings > Authorized domains** needs `loss23.github.io`.

Changes to `public/` publish on their own. Changes to `server/`, `public/catalog.js` or `public/config.js` also need a Worker deploy: `npm install`, `npx wrangler login`, `npm run deploy`. Prices live in both places, so orders are refused until the Worker matches the site.

## Hosting

Every push to `main` runs the server tests, then publishes `public/` to GitHub Pages at https://loss23.github.io/DashIT/. Pages can only serve files, so logins and orders also need the Cloudflare Worker. The Worker serves its own copy of the site too. If you rename the repo owner or the Worker, update `API` in `public/app.js` and `PAGES` in `server/worker.js`.

## Who sees what

- Open orders: pros see the client name, area, services and description. Never the street address or email.
- The street address goes only to the pro who has the job, and only while it is active.
- Quotes are visible to the client and the pro who sent them. Messages are between the client and the current pro.
- Nobody can take or rate their own order.

## Not built yet

Card payments, email or text alerts for new jobs, background checks, and terms and privacy pages.
