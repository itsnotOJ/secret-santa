import type { KeyboardEvent } from 'react';

/**
 * Focus moves between "Reveal my match" and "Hide it", so a held Enter key would
 * press one after the other. Only a fresh key press counts.
 */
export function ignoreHeldEnter(event: KeyboardEvent) {
  if (event.repeat && event.key === 'Enter') event.preventDefault();
}
