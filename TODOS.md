# TODOS

## Design

### Write DESIGN.md before Prompt 4

**What:** Run /design-consultation to write DESIGN.md: type scale, component rules, states and voice.

**Why:** Prompt 4's visual polish needs one fixed reference. Without it, styles drift screen by screen. The tokens in `src/styles/tokens.css` cover values but not rules.

**Context:** Proposed by the design review of the Prompt 2 screens (issue 18, 2026-12-04) and accepted as a TODO. It needs the organiser screens to exist first, so the consultation can look at them.

**Effort:** S (human ~1h / CC ~20min)
**Priority:** P2
**Depends on:** Prompt 2 screens built

## Assets

### Compose the link-preview image from the icon art

**What:** Build `og-image.png` from the same drawing as `assets-src/icon.svg`. Right now `og-image.svg` holds a hand-copied version.

**Why:** If the icon is redesigned, the link preview can silently keep showing the old art.

**Context:**
- Found by eng review D8 (task T6, `og-image.svg:5-14`).
- Deferred by CEO review D23 on 2026-12-04, so Prompt 2 can stay focused on the UI.
- The current preview works.
- Where to start: have `scripts/render-icons.mjs` inline the icon's inner SVG into the OG layout. Then run `npm run icons` and check `public/og-image.png`.

**Effort:** S (human ~1h / CC ~10min)
**Priority:** P3
**Depends on:** None (best done once the UI's look is final)

## Tickets

### Pad ticket JSON to fixed-size steps

**What:** Before encrypting, pad the ticket JSON with trailing spaces up to the next 256-byte step.

**Why:** Link length roughly shows how long the recipient's name and hints are.

**Context:**
- Approved in eng review D17 (task T14, `ticket.ts:78-91`).
- Deferred by CEO review D28 on 2026-12-04. Anyone who sees a link can open it, since the key is inside, so hiding the length protects little.
- Padding makes every link about 140 characters longer.
- Adding it later is safe: trailing spaces parse fine, and old links keep decoding.

**Effort:** S (human ~1h / CC ~10min)
**Priority:** P3
**Depends on:** None

## Completed
