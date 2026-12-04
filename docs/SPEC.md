# Secret Santa — Product spec

This file is the source of truth for product behaviour. If code and this spec
disagree, the spec wins (or the spec gets updated on purpose first).

## What it is

A minimalist, mobile-first Secret Santa web app. Any organiser can run a gift
draw for their group from their phone. No accounts, no server, no database.
Hosted on Vercel as a static site.

## Organiser flow

1. Optionally enters a **group name** (≤ 60 characters).
2. Adds **names**:
   - minimum 3, maximum 50 people
   - each name trimmed (inner whitespace collapsed), 1–40 characters
   - unique, ignoring case
   - each person can have optional **gift hints** (≤ 200 characters)
   - lengths are counted in Unicode code points (an emoji counts as 1)
3. Taps **"Shuffle & match"**. Everyone is assigned one person to buy for.
   - Nobody gets themselves.
   - Matching uses **Sattolo's algorithm** with `crypto.getRandomValues`
     (never `Math.random`), so the result is one single loop
     (A → B → C → … → A).
4. Sees a list of names. Each has a **"Send"** button:
   - uses `navigator.share` when available, otherwise copies to the clipboard
   - the organiser sends each person their own message privately
     (e.g. WhatsApp).
5. The **draft** and the **finished draw** are saved in `localStorage` on the
   organiser's phone only, so they can send messages later.
   - The saved draw holds each person's name and ticket, not the plain-text
     pairings.
   - **"Edit & reshuffle"** and **"New draw"**, each with an in-page
     confirmation. Both warn that links already sent should no longer be used
     (see "Old links" below).
   - No `alert` / `confirm` / `prompt` dialogs anywhere.

## Participant flow

1. Opens their personal link: `https://<domain>/r#<ticket>`.
2. Sees **"Hi, <their name>"** and a **"Reveal my match"** button, so the match
   isn't shown by accident.
3. After revealing: the person they're buying for, that person's gift hints,
   and a **"Hide it"** button.
4. Fallback: a **"Paste your message"** screen that pulls the ticket out of
   anything pasted: a full message, a full link, or the bare ticket.
5. A wrong, tampered or truncated ticket fails cleanly with a friendly error.

## The ticket (no-server privacy model)

- Payload: `{ v: 1, from, to, hints, group }`
  (`hints` and `group` are `""` when empty).
- Encrypted with **AES-GCM** using a fresh random **128-bit key** and a fresh
  12-byte IV per ticket.
- Format: `key (16 bytes) + iv (12 bytes) + ciphertext (incl. 16-byte tag)`,
  base64url-encoded without padding.
- Lives in the URL **hash**, so browsers never send it to Vercel and it isn't
  in server logs.
- **Purpose:** the organiser can copy and send messages without seeing who got
  whom. It stops casual peeking, **not a determined organiser**: the key
  travels inside the ticket, so anyone with a link (or the organiser's phone)
  can decode it.

### Old links

There is no server, so a link that was sent can't be revoked. After "Edit &
reshuffle" or "New draw", old links still open and show the **old** match. The
UI warning must say this plainly and tell the organiser to let people know
which message is current.

Decided: tickets carry no draw date or draw id, so the reveal screen can't tell an
old link from a current one.

## Message template

```
🎅 Secret Santa · <group>
Hi <name>! Tap to see who you're buying for:
<link>

Keep it secret 🤫
```

With no group name, the first line is just `🎅 Secret Santa`.

## Home-screen bookmark (not an offline PWA)

- No service worker.
- `manifest.webmanifest`: name, short_name "Secret Santa", display
  "standalone", theme and background colours, icons 192, 512 and 512 maskable.
- `apple-touch-icon` 180 px, `favicon.svg`, apple-mobile-web-app meta tags.
- Open Graph and Twitter card tags with a 1200×630 `og-image.png`.
- One SVG icon source (`assets-src/icon.svg`); `npm run icons` renders the PNGs.

## Design direction

Minimal and warm: holly-red background `#9e1b22`, paper-white "gift tag"
cards, pine-green buttons `#1f4d3a`, gold focus ring `#e9b949`. Young Serif
for headings, Inter for body text. Light and dark themes. 44 px tap targets,
16 px inputs, visible focus, respects reduced motion.
