# Secret Santa

A minimalist, mobile-first Secret Santa web app. The organiser adds names on
their phone, taps **Shuffle & match**, and sends each person a private link
(over WhatsApp or similar). Each person opens their link to see who they're
buying for.

No accounts, no server, no database: a static site on Vercel.

## How privacy works (and its limits)

Each person's link looks like `https://<domain>/r#<ticket>`. The ticket is their
match, encrypted with AES-GCM using a fresh random key.

- The ticket sits in the URL **hash**. Browsers never send the hash to the
  server, so Vercel never sees or logs it.
- The organiser can copy and send every message without seeing who got whom.

**This stops casual peeking, not a determined organiser.** The decryption key
travels inside the link itself, because there is no server to keep it. Anyone
who has a link, or who digs into the organiser's phone, can work out that
match. Treat it like a folded piece of paper, not a locked safe.

Because there is no server, sent links can't be cancelled. If the organiser
reshuffles, old links still open and show the old match, so tell everyone
which message is the current one.

The draw is saved only in the organiser's browser (`localStorage`). Clearing
browser data deletes it.

## Development

Requires Node 20.19+ (CI uses Node 24).

```sh
npm install
npm run dev          # local dev server
npm test             # unit tests (Vitest)
npx playwright install --only-shell chromium webkit   # once, for e2e and icons
npm run test:e2e     # end-to-end tests (Playwright: iPhone 13 in WebKit, Pixel 7 in Chromium)
npm run lint && npm run typecheck && npm run build
```

Icons and the link-preview image are rendered from `assets-src/*.svg` with
`npm run icons`.

## Deploying

Import the repo into Vercel (framework preset: Vite). `vercel.json` rewrites
every path to `index.html`, so `/r` works on refresh. For absolute
link-preview URLs the build uses `SITE_URL` if set, otherwise Vercel's
production domain.

See [docs/SPEC.md](docs/SPEC.md) for the full product rules.
