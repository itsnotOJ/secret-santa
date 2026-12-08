# TODOS

## Organiser screens

### Decide how two open tabs share one draw

**What:** Give the draft and draw a clear owner when the organiser has the app open in two tabs.

**Why:** These cases are still unhandled:

- A Setup tab's autosave can overwrite another tab's draft.
- An old Setup tab's Shuffle replaces a draw another tab is still sending.
- Edit or New draw in an old tab acts on another tab's draft when storage holds no draw.

The Send screen already refuses to hand out links from a replaced draw, and Edit and New draw switch to the newer draw instead of deleting it.

**Context:** Found by the /review adversarial passes on the Prompt 2 diff (2026-12-04) and left open as a product decision. Options include a `storage` event listener that reloads or warns, or an in-page confirm before overwriting a draw with a different id.

**Effort:** S-M (human ~3h / CC ~30min)
**Priority:** P2
**Depends on:** None

### Recover from a share sheet that never settles

**What:** Clear the "sending" state if `navigator.share` neither resolves nor rejects, using a timeout or `visibilitychange`.

**Why:** Some in-app browsers never settle the promise when the sheet is dismissed. Every Send and Copy button then stays inactive until a reload.

**Context:** From the /review adversarial pass (2026-12-04). It needs a test on real WebViews (WhatsApp and Instagram in-app browsers) before choosing a timeout.

**Effort:** S (human ~1h / CC ~15min)
**Priority:** P3
**Depends on:** Real-device testing

### Make Undo reachable for keyboard users on long lists

**What:** After Remove, either move focus to the toast's Undo, or render the toast next to the list's top so it comes early in the tab order.

**Why:** With many people, a keyboard user can't tab past every row to Undo inside 5 seconds. The countdown only pauses once focus is in the toast.

**Context:** From the /review adversarial pass (2026-12-04). The design review chose "focus moves to the next remove button", so this needs a design decision.

**Effort:** S (human ~1h / CC ~10min)
**Priority:** P3
**Depends on:** A design decision

### Say how long a saved draw lasts

**What:** Decide whether the Send screen should warn that a saved draw can disappear, and in what words.

**Why:** "Keep this page in case someone loses their message" relies on browser storage. Safari can delete it after about a week without a visit, and a home-screen icon or another browser doesn't share it.

**Context:** From the v1.0.0 review (2026-12-08), from platform knowledge and not tested on a phone. Check on an iPhone first, including whether `navigator.storage.persist()` helps.

**Effort:** S (human ~1h / CC ~10min)
**Priority:** P2
**Depends on:** A check on a real iPhone

## Participant screens

### Small gaps found by QA

**What:** Decide whether each of these is worth a change:

- Tapping "Open my ticket" with an empty box does nothing and says nothing.
- A link that an email app has split over two lines, or that is percent-encoded, isn't recognised when pasted. The error asks for the whole message again, which won't help.
- On Send, if copying fails twice for the same person, focus doesn't go back to the text to copy. The text is still on screen.

**Why:** None of them loses data or gives a wrong match, but each can leave someone stuck for a moment.

**Context:** Found by /qa on the production build (2026-12-07). The first needs new wording, and the second changes ticket extraction in `src/lib/ticket.ts`, so they were left for a product decision.

**Effort:** S (human ~2h / CC ~20min)
**Priority:** P3
**Depends on:** None

## Tickets

### Pad ticket JSON to fixed-size steps

**What:** Before encrypting, pad the ticket JSON with trailing spaces up to the next 256-byte step.

**Why:** Link length roughly shows how long the recipient's name and hints are.

**Context:**

- Approved in eng review D17 (task T14, `encodeTicket` in `src/lib/ticket.ts`).
- Deferred by CEO review D28 on 2026-12-04. Anyone who sees a link can open it, since the key is inside, so hiding the length protects little.
- Padding makes every link about 140 characters longer.
- Adding it later is safe: trailing spaces parse fine, and old links keep decoding.

**Effort:** S (human ~1h / CC ~10min)
**Priority:** P3
**Depends on:** None

## Completed

### Compose the link-preview image from the icon art

`scripts/render-icons.mjs` now puts the `art` group of `assets-src/icon.svg` into the link preview, so the two can't drift apart.

**Completed:** Prompt 4 (2026-12-07)
