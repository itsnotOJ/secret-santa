import type { KeyboardEvent } from 'react';

const DOUBLE_TAP_MS = 400;

/**
 * Whether a tap now is the second half of a double-tap that began at `since` (epoch ms). For
 * buttons whose second tap does something else, such as confirming or hiding the match.
 */
export function isDoubleTap(since: number): boolean {
  const elapsed = Date.now() - since;
  return elapsed >= 0 && elapsed < DOUBLE_TAP_MS; // negative if the clock was set back
}

/** On the same buttons, a held Enter key would press again and again. Only a fresh press counts. */
export function ignoreHeldEnter(event: KeyboardEvent) {
  if (event.repeat && event.key === 'Enter') event.preventDefault();
}
