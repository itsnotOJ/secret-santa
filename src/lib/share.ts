/**
 * Sending one person's message: the native share sheet when there is one,
 * otherwise the clipboard. The rule for "sent" (docs/SPEC.md):
 * - 'shared' / 'copied' mean the organiser handed the message on: mark sent.
 * - 'cancelled' (they closed the share sheet) changes nothing.
 * - 'failed' means neither worked: show the text so they can copy it by hand.
 * A share that fails for any reason other than a cancel falls back to copying.
 */
export type SendOutcome = 'shared' | 'copied' | 'cancelled' | 'failed';

export interface ShareCapable {
  share?: ((data: ShareData) => Promise<void>) | undefined;
  clipboard?: Pick<Clipboard, 'writeText'> | undefined;
}

export async function copyText(text: string, nav: ShareCapable): Promise<SendOutcome> {
  if (!nav.clipboard) return 'failed';
  try {
    await nav.clipboard.writeText(text);
    return 'copied';
  } catch {
    return 'failed';
  }
}

export async function shareText(text: string, nav: ShareCapable): Promise<SendOutcome> {
  if (typeof nav.share === 'function') {
    try {
      // No `url`: the link is in the text, and some apps would show it twice.
      await nav.share({ text });
      return 'shared';
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return 'cancelled';
      // NotAllowedError, TypeError, etc.: fall back to the clipboard.
    }
  }
  return copyText(text, nav);
}

/** Whether an outcome should mark the person as sent. */
export function countsAsSent(outcome: SendOutcome): boolean {
  return outcome === 'shared' || outcome === 'copied';
}
