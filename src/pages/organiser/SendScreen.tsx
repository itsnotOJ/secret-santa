import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { buildMessage, buildRevealLink, revealOrigin } from '../../lib/message.ts';
import {
  copyText,
  countsAsSent,
  shareText,
  type ShareCapable,
  type SendOutcome,
} from '../../lib/share.ts';
import type { AppStorage, DrawEntry, SavedDraw } from '../../lib/storage.ts';
import { ignoreHeldEnter, isDoubleTap } from '../accidentalPress.ts';
import StorageNotice from './StorageNotice.tsx';
import { useTimedReset } from './useTimedReset.ts';

const CONFIRM_MS = 4000;
const OLD_LINKS_WARNING =
  "Links you've already sent will still open and show the old match. Tell everyone which message is the new one.";

type Confirming = 'edit' | 'new' | null;

interface Props {
  draw: SavedDraw;
  storage: AppStorage;
  nav: ShareCapable;
  /** Build-time public origin; '' falls back to this page's origin. */
  siteUrl: string;
  /** Move focus to the heading on mount (straight after a shuffle). */
  focusHeadingOnMount: boolean;
  /** False when saving the draw failed: sent marks then live only in this tab. */
  saved: boolean;
  onEdit: () => void;
  onNewDraw: () => void;
}

/** A different draw is stored now. A missing one doesn't count: it was cleared, not replaced. */
function isReplaced(storage: AppStorage, id: string): boolean {
  const stored = storage.loadDraw();
  return stored !== null && stored.id !== id;
}

export default function SendScreen({
  draw,
  storage,
  nav,
  siteUrl,
  focusHeadingOnMount,
  saved,
  onEdit,
  onNewDraw,
}: Props) {
  const [entries, setEntries] = useState<DrawEntry[]>(draw.entries);
  const [notes, setNotes] = useState<ReadonlyMap<string, string>>(() => new Map());
  const [fallbackFor, setFallbackFor] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  /** Whether this draw is in storage; false after a failed save or if it vanished. */
  const [inStorage, setInStorage] = useState(saved);
  const [saveFailed, setSaveFailed] = useState(!saved);
  const [confirming, setConfirming] = useState<Confirming>(null);
  const [announcement, setAnnouncement] = useState('');

  /** Current entries for code that runs after an await (the announcement count). */
  const entriesRef = useRef(entries);
  useEffect(() => {
    entriesRef.current = entries;
  }, [entries]);
  /** When the confirmation appeared, so a double-tap can't confirm it unread. */
  const askedAt = useRef(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const fallbackText = useRef<HTMLTextAreaElement>(null);
  const warningId = useId();
  const fallbackId = useId();

  // Layout effects move focus as the screen appears; a plain effect can run later, mid-tap.
  useLayoutEffect(() => {
    if (focusHeadingOnMount) heading.current?.focus();
  }, [focusHeadingOnMount]);

  useEffect(() => {
    if (fallbackFor === null) return;
    fallbackText.current?.focus();
    fallbackText.current?.select();
  }, [fallbackFor]);

  // The copy-by-hand box needs no tap here to be used, so also check when another tab saves.
  useEffect(() => {
    const check = () => {
      if (saved && isReplaced(storage, draw.id)) setStale(true);
    };
    window.addEventListener('storage', check);
    return () => window.removeEventListener('storage', check);
  }, [saved, storage, draw.id]);

  const confirmTimer = useTimedReset(confirming, CONFIRM_MS, () => setConfirming(null));

  const origin = revealOrigin(siteUrl, window.location.origin);
  const messageFor = (entry: DrawEntry) =>
    buildMessage({
      group: draw.groupName,
      name: entry.name,
      link: buildRevealLink(origin, entry.ticket),
    });

  const sentCount = entries.filter((e) => e.sent).length;
  const allSent = sentCount === entries.length;

  function markSent(name: string, note: string) {
    // A draw that never reached storage can't be marked there; it isn't "stale".
    let result = inStorage ? storage.markSent(draw.id, name) : 'failed';
    if (result === 'stale' && storage.loadDraw() === null) {
      // Gone (site data cleared, storage evicted), not replaced: keep going in memory.
      setInStorage(false);
      result = 'failed';
    }
    if (result === 'stale') setStale(true);
    if (result === 'failed') setSaveFailed(true);
    // The ref is always current, even after an await, so the count below is right.
    const updated = entriesRef.current.map((e) => (e.name === name ? { ...e, sent: true } : e));
    entriesRef.current = updated;
    setEntries(updated);
    // Functional updates, for the same reason.
    setNotes((prev) => new Map(prev).set(name, note));
    setFallbackFor((current) => (current === name ? null : current));
    const count = updated.filter((e) => e.sent).length;
    setAnnouncement(`${note}. ${count} of ${updated.length} sent.`);
  }

  function handle(entry: DrawEntry, outcome: SendOutcome) {
    if (outcome === 'cancelled') return;
    if (outcome === 'failed') {
      setFallbackFor(entry.name);
      return;
    }
    if (countsAsSent(outcome)) {
      markSent(
        entry.name,
        outcome === 'copied'
          ? `Copied ${entry.name}'s message, paste it into a chat`
          : `Sent to ${entry.name}`,
      );
    }
  }

  async function run(entry: DrawEntry, action: typeof shareText) {
    if (pending !== null || stale) return;
    // Another tab may have saved a newer draw: never hand out an outdated link.
    // Only a different stored draw counts; a missing one is handled in markSent.
    // `saved`, not `inStorage`: a draw that vanished can still be replaced afterwards.
    if (saved && isReplaced(storage, draw.id)) {
      setStale(true);
      return;
    }
    setPending(entry.name);
    const outcome = await action(messageFor(entry), nav);
    setPending(null);
    handle(entry, outcome);
  }

  function tapFooter(kind: 'edit' | 'new') {
    if (confirming !== kind) {
      askedAt.current = Date.now();
      setConfirming(kind);
      return;
    }
    if (isDoubleTap(askedAt.current)) return;
    setConfirming(null);
    if (kind === 'edit') onEdit();
    else onNewDraw();
  }

  // One string per element here and in the counts: a browser translating the page replaces text
  // nodes, and React crashes when it removes one of several that is no longer there.
  const warning =
    confirming === null
      ? ''
      : `${confirming === 'new' ? 'This clears every name from this phone. ' : ''}${OLD_LINKS_WARNING}`;

  const fallbackEntry = entries.find((e) => e.name === fallbackFor);

  return (
    <main className="page">
      <header className="masthead">
        <h1 ref={heading} tabIndex={-1} translate={draw.groupName ? 'no' : undefined}>
          {draw.groupName || 'Matched!'}
        </h1>
        <p className="masthead__sub">
          Send each person their own message, privately. The match is hidden inside, so you
          won&apos;t see it by accident.
        </p>
      </header>

      {!storage.persistent && <StorageNotice />}
      {stale && (
        <p className="notice" role="alert">
          This draw was replaced in another tab. Reload this page before sending more.
        </p>
      )}
      {saveFailed && !stale && (
        <p className="notice" role="alert">
          Couldn&apos;t save who&apos;s been sent. Keep this tab open until you&apos;re done.
        </p>
      )}

      <section aria-labelledby={`${warningId}-progress`}>
        <p id={`${warningId}-progress`} className="send__progress">
          {`${sentCount} of ${entries.length} sent`}
        </p>
        {allSent && (
          <p className="send__done">
            All sent. Keep this page in case someone loses their message.
          </p>
        )}
        <ul className="send-list">
          {entries.map((entry) => {
            const busy = pending === entry.name;
            return (
              <li key={entry.name} className="gift-tag send-row">
                <div className="send-row__main">
                  <span translate="no" className="send-row__name">
                    {entry.name}
                  </span>
                  <span className={entry.sent ? 'send-row__status is-sent' : 'send-row__status'}>
                    {notes.get(entry.name) ?? (entry.sent ? '✓ Sent' : 'Not sent yet')}
                  </span>
                </div>
                <div className="send-row__actions">
                  <button
                    type="button"
                    className={entry.sent ? 'button button--quiet' : 'button'}
                    aria-label={`${entry.sent ? 'Send again to' : 'Send to'} ${entry.name}`}
                    aria-busy={busy || undefined}
                    disabled={stale}
                    onClick={() => void run(entry, shareText)}
                  >
                    {entry.sent ? 'Send again' : 'Send'}
                  </button>
                  <button
                    type="button"
                    className="text-button"
                    aria-label={`Copy message for ${entry.name}`}
                    disabled={stale}
                    onClick={() => void run(entry, copyText)}
                  >
                    Copy
                  </button>
                </div>
                {fallbackEntry === entry && !stale && (
                  <div className="fallback">
                    <label htmlFor={fallbackId}>
                      Copy didn&apos;t work. Select this text and send it to {entry.name}.
                    </label>
                    <textarea
                      id={fallbackId}
                      ref={fallbackText}
                      readOnly
                      rows={6}
                      value={messageFor(entry)}
                      onFocus={(e) => e.currentTarget.select()}
                    />
                    <button
                      type="button"
                      className="button"
                      onClick={() => markSent(entry.name, `Marked ${entry.name} as sent`)}
                    >
                      Mark as sent
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <p className="visually-hidden" aria-live="polite">
        {announcement}
      </p>

      <footer className="send-footer" {...confirmTimer}>
        <div className="send-footer__buttons">
          <button
            type="button"
            className="button button--outline"
            aria-describedby={confirming === 'edit' ? warningId : undefined}
            onKeyDown={ignoreHeldEnter}
            onClick={() => tapFooter('edit')}
          >
            {confirming === 'edit' ? 'Tap again to confirm' : 'Edit & reshuffle'}
          </button>
          <button
            type="button"
            className="button button--outline button--danger"
            aria-describedby={confirming === 'new' ? warningId : undefined}
            onKeyDown={ignoreHeldEnter}
            onClick={() => tapFooter('new')}
          >
            {confirming === 'new' ? 'Tap again to confirm' : 'New draw'}
          </button>
        </div>
        <p id={warningId} className="send-footer__warning" aria-live="polite">
          {warning}
        </p>
      </footer>
    </main>
  );
}
