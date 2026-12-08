# CLAUDE.md — project conventions

Read `docs/SPEC.md` first: it is the source of truth for product rules.

## Stack (fixed: ask before adding any dependency)

- Vite + React 19 + TypeScript 6 (strict, `noUncheckedIndexedAccess`,
  `exactOptionalPropertyTypes`), npm.
  - TypeScript is pinned to 6.0.x because typescript-eslint does not support 7 yet.
- Plain CSS with CSS variables (`src/styles/tokens.css`). No Tailwind, no UI library.
- Vitest (unit, `src/**/*.test.ts`, node environment; component tests
  `src/**/*.test.tsx` opt into jsdom with a `// @vitest-environment jsdom` first line and use
  Testing Library + jest-dom), Playwright + axe (e2e, `e2e/`: iPhone 13 in WebKit,
  Pixel 7 in Chromium). Import `test` from `e2e/fixtures.ts`: it fails on any console output.
- ESLint (flat config) + Prettier (single quotes, semicolons, width 100).
- No router library: `src/App.tsx` switches on `location.pathname` (`/r` = reveal).

## Commands

| Task            | Command                                                                                |
| --------------- | -------------------------------------------------------------------------------------- |
| Dev server      | `npm run dev`                                                                          |
| Unit tests      | `npm test` (watch: `npm run test:watch`)                                               |
| E2E tests       | `npm run test:e2e` (first time: `npx playwright install --only-shell chromium webkit`) |
| Live smoke test | `npm run test:live` with `LIVE_URL` set (not part of CI)                               |
| Lint / format   | `npm run lint`, `npm run format`, `npm run format:check`                               |
| Typecheck       | `npm run typecheck`                                                                    |
| Build           | `npm run build`                                                                        |
| Re-render icons | `npm run icons` (after editing `assets-src/*.svg`)                                     |

Before committing: lint, format:check, typecheck, test and build must all pass. CI runs these,
then test:e2e.

## Layout

- `src/lib/` — pure logic, no React. Every module has a `*.test.ts` beside it.
  - `random.ts` — the only source of randomness (`crypto.getRandomValues`).
  - `draw.ts` — validation + Sattolo matching.
  - `ticket.ts` — AES-GCM ticket encode/decode/extract.
  - `message.ts` — reveal link + message text.
  - `storage.ts` — safe, versioned localStorage (`secret-santa:v1:*`).
  - `routes.ts` — route constants.
  - `site-url.ts` — build-time public origin (VITE_SITE_URL / Vercel), validated.
  - `organise.ts` — validated people -> saved draw (match + tickets + id).
  - `share.ts` — share sheet / clipboard and the "sent" rule.
- `src/pages/` — `Organise.tsx` (Cover -> Setup -> Send, components in `organiser/`) and `Reveal.tsx`
  (greeting -> reveal, plus paste and unsupported-browser screens, components in `reveal/`).
- `src/styles/` — `tokens.css` (all design values), `base.css` (resets, globals),
  `organise.css` (organiser screens, plus the buttons, fields and masthead the reveal page
  shares), `cover.css` (the cover), `reveal.css` (participant screens).
- `assets-src/` — SVG sources for icons and the OG image. `public/` holds the
  rendered output; don't hand-edit the PNGs.

## Rules

- Never use `Math.random` (ESLint blocks it). Use `src/lib/random.ts`.
- Never use `alert`, `confirm` or `prompt` (ESLint blocks them). Use in-page UI.
- Library functions don't throw for user-caused problems: return result objects
  (`{ ok: true, ... } | { ok: false, error }`). Throwing is for programmer errors.
- Tickets stay in the URL hash. Never put names, tickets or hints in a query
  string, a path, analytics or logs.
- The saved draw stores names + tickets, not plain-text pairings.
- All colours, fonts, spacing and durations come from CSS variables in `tokens.css`.
- Accessibility: 44px tap targets, 16px minimum input font, visible focus
  (gold ring), honour `prefers-reduced-motion` and `prefers-color-scheme`.
- Commits: small, conventional (`feat:`, `fix:`, `chore:`, `test:`, `docs:`, `ci:`).

## Decisions (settled — don't reopen)

- **No draw date or draw id in the ticket.** The schema stays `{ v: 1, from, to, hints, group }`.
  The reshuffle / new-draw warning says plainly that old links still show the old match.
- **Fonts load from Google Fonts.** Sending visitors' IPs to Google is accepted; don't self-host.
- **Group name limit is 60 characters.**
- **Vercel project name: `secretsanta`.** Open Graph URLs come from Vercel's production domain at
  build time (`VERCEL_PROJECT_PRODUCTION_URL`), or `VITE_SITE_URL` if set. Don't hard-code a domain.
