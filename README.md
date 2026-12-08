# Secret Santa

Live site: <https://secret-santa-taupe-xi.vercel.app>

A minimalist, mobile-first Secret Santa web app. The organiser adds names on
their phone, taps **Shuffle & match**, and sends each person a private link
(over WhatsApp or similar). Each person opens their link to see who they're
buying for.

No accounts, no server, no database: a static site on Vercel.

## How it works

1. The organiser adds names (3 to 50) and optional gift hints.
2. **Shuffle & match** puts everyone in one random loop, so nobody draws themselves.
3. Each match is encrypted into a **ticket**, and the ticket goes into that person's link.
4. The organiser sends each person their message from the share sheet or by copying it.
5. The link opens a page that decrypts the ticket in the browser and shows the match after a tap.

There is no server to ask: everything a link needs is inside the link.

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

## Local setup

Requires Node 24.15+ or 22.22.2+ (CI uses Node 24).

```sh
npm install
npx playwright install --only-shell chromium webkit   # once, for e2e tests and icons
npm run dev
```

No environment variables are needed locally. See [.env.example](.env.example) for the one used in
production.

## Scripts

| Command                          | What it does                                                       |
| -------------------------------- | ------------------------------------------------------------------ |
| `npm run dev`                    | Local dev server                                                   |
| `npm run build`                  | Typecheck and build into `dist/`                                   |
| `npm run preview`                | Serve the build with the live site's security headers              |
| `npm test`                       | Unit and component tests (Vitest)                                  |
| `npm run test:e2e`               | End-to-end tests: iPhone 13 in WebKit, Pixel 7 in Chromium         |
| `npm run test:live`              | Smoke test of the deployed site (needs `LIVE_URL`, not part of CI) |
| `npm run lint`, `npm run format` | ESLint, Prettier                                                   |
| `npm run icons`                  | Render the icons and link-preview image from `assets-src/*.svg`    |

## Deploying

1. Import the repo at [vercel.com/new](https://vercel.com/new): framework preset **Vite**, build
   command `npm run build`, output directory `dist`.
2. Set `VITE_SITE_URL` to the live address (for example `https://example.com`) for Production and
   Preview, then redeploy. Message links and link previews use it, even in a draw run on a preview
   deploy. Without it, the build uses Vercel's production domain.
3. Check the result with `LIVE_URL` set to the same address:

   ```sh
   LIVE_URL=https://example.com npm run test:live                  # macOS, Linux, Git Bash
   $env:LIVE_URL = 'https://example.com'; npm run test:live        # PowerShell
   ```

`vercel.json` holds the rewrites (so `/r` works on refresh), the security headers and the caching
rules. The Content-Security-Policy allows this site and Google Fonts only.

See [docs/SPEC.md](docs/SPEC.md) for the full product rules.

## Licence

[MIT](LICENSE)
