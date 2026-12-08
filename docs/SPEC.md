# Secret Santa — Product spec

This file is the source of truth for product behaviour. If code and this spec
disagree, the spec wins (or the spec gets updated on purpose first).

## What it is

A minimalist, mobile-first Secret Santa web app. Any organiser can run a gift
draw for their group from their phone. No accounts, no server, no database.
Hosted on Vercel as a static site.

## Organiser flow

A new organiser first sees the **cover**: a wrapped present with the name, a line
on what the app does, and **"Start now"** on the gift tag. Under the line, "Received
a message? Open it here" leads to the paste screen. The cover is skipped once a
name or group name has been typed, or a draw is saved.

1. Optionally enters a **group name** (≤ 60 characters).
2. Adds **names**:
   - minimum 3, maximum 50 people
   - each name trimmed (inner whitespace collapsed), 1–40 characters
   - unique, ignoring case
   - each person can have optional **gift hints** (≤ 200 characters)
   - lengths are counted in Unicode code points (an emoji counts as 1)
3. Taps **"Shuffle & match"**. Everyone is assigned one person to buy for.
   - A name typed but not added stops the shuffle and says so, so nobody is
     left out by accident.
   - Nobody gets themselves.
   - Matching uses **Sattolo's algorithm** with `crypto.getRandomValues`
     (never `Math.random`), so the result is one single loop
     (A → B → C → … → A).
4. Sees a list of names. Each has a **"Send"** button (and a **"Copy"**
   button for desktop):
   - uses `navigator.share` when available, otherwise copies to the clipboard
   - the organiser sends each person their own message privately
     (e.g. WhatsApp).
   - **"Sent" rule:** a person is marked sent only when the share sheet
     completes or the copy succeeds. Closing the share sheet (a cancel) changes
     nothing. If sharing fails for any other reason, the message is copied
     instead. If copying fails too, the message is shown so it can be copied
     by hand. "Sent" means "handed to another app"; the app can't know the
     message was actually delivered.
   - Links always use the site's public address (set at build time), even if
     the organiser opened a preview deploy. Local builds with no address set use
     the page's own.
5. The **draft** and the **finished draw** are saved in `localStorage` on the
   organiser's phone only, so they can send messages later.
   - The saved draw holds each person's name and ticket, not the plain-text
     pairings, plus which people have been sent their message.
   - The draft (names, hints, group name) is **kept** while a draw exists, so
     "Edit & reshuffle" brings back everything as typed. If the draft has gone
     missing, Edit falls back to the draw's names with empty hints (hints only
     live inside the tickets).
   - If storage isn't available (private mode, storage turned off), the page
     says so: the draw only lasts until the tab is closed.
   - Reopening the app with a saved draw goes straight to the send list.
   - **"Edit & reshuffle"** and **"New draw"**, each with an in-page
     confirmation that a double-tap can't skip. Both warn that links already sent should no longer be used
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
- Always ends in a letter or digit (a new key is drawn if not), because some apps
  leave a final `-` or `_` out of a tappable link.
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
- `apple-touch-icon` 180 px, `favicon.svg` and `favicon-32.png`, apple-mobile-web-app meta tags.
- Open Graph and Twitter card tags with a 1200×630 `og-image.png`.
- One SVG icon source (`assets-src/icon.svg`); `npm run icons` renders the PNGs.

## Design direction

Minimal and warm: holly-red background `#9e1b22`, paper-white "gift tag"
cards `#fffdf9`, pine-green buttons `#1f4d3a`, gold focus ring `#e9b949`.
People appear as paper gift tags with a punched hole and string. Dark theme:
page `#2a0a0d`, tags `#1c1213` with a lighter edge, lighter pine buttons
`#2f7559`. Young Serif for headings, Inter for body text. One centred column,
520 px at most. The reveal is the only animation. 44 px tap targets, 16 px
inputs, visible focus, respects reduced motion.

The cover is the exception to the colours and the column: the picture
`src/assets/cover.webp` (green wrapping paper, holly-red ribbon) fills the screen in
both themes, with the button always on its tag.
