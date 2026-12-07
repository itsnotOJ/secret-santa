import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { REVEAL_PATH } from '../lib/routes.ts';
import { decodeFromPastedText, isCryptoSupported, type TicketPayload } from '../lib/ticket.ts';
import GreetingScreen from './reveal/GreetingScreen.tsx';
import PasteScreen, { type PasteReason, type PasteResult } from './reveal/PasteScreen.tsx';
import RevealScreen from './reveal/RevealScreen.tsx';
import UnsupportedScreen from './reveal/UnsupportedScreen.tsx';
import '../styles/organise.css';
import '../styles/reveal.css';

/** Generic on every screen: a name in the title would show in tab lists and history. */
const PAGE_TITLE = 'Your Secret Santa';

/** "Reveal" and "Hide it" sit in nearly the same spot: a double-tap must not press both. */
const DOUBLE_TAP_MS = 400;

/** 'none' when the screen is the first thing on the page; 'heading' when it replaced another. */
type Focus = 'none' | 'heading';

type View =
  | { screen: 'decoding' }
  | { screen: 'unsupported'; focus: Focus }
  | { screen: 'paste'; reason: PasteReason; focus: Focus }
  | { screen: 'greeting'; payload: TicketPayload; focus: 'heading' | 'button' }
  /** animate: only the first reveal of a ticket plays the animation. */
  | { screen: 'revealed'; payload: TicketPayload; animate: boolean };

interface Props {
  /** Test seam: defaults to the browser's real Web Crypto support. */
  cryptoSupported?: boolean | undefined;
  /** Test seam: lets tests control when a decode finishes. */
  decode?: typeof decodeFromPastedText | undefined;
}

/** What to show before any decode: decided from the hash alone. */
function viewForHash(canCrypto: boolean, focus: Focus): View {
  if (!canCrypto) return { screen: 'unsupported', focus };
  if (window.location.hash.length <= 1) return { screen: 'paste', reason: 'none', focus };
  return { screen: 'decoding' };
}

/**
 * Participant flow at /r#<ticket>: greeting -> reveal, or the paste screen when
 * there is no ticket or it doesn't decode. Nothing decoded is ever logged or sent.
 */
export default function Reveal({ cryptoSupported, decode = decodeFromPastedText }: Props) {
  const [canCrypto] = useState(() => cryptoSupported ?? isCryptoSupported());
  const [view, setView] = useState<View>(() => viewForHash(canCrypto, 'none'));
  /** Bumped on every link opened, so the paste screen starts empty each time. */
  const [generation, setGeneration] = useState(0);
  /** Whether this ticket has been revealed once already (no second animation). */
  const revealedOnce = useRef(false);
  const swappedAt = useRef(0);
  /** Bumped by every decode; a result for an older number is ignored. */
  const request = useRef(0);

  /** Decodes the ticket in the hash, which is left exactly as it is so a reload still works. */
  const decodeHash = useCallback(
    async (id: number) => {
      const result = await decode(window.location.hash);
      if (id !== request.current) return;
      if (result.ok) setView({ screen: 'greeting', payload: result.payload, focus: 'heading' });
      else if (result.error === 'unsupported') setView({ screen: 'unsupported', focus: 'heading' });
      else setView({ screen: 'paste', reason: 'bad-link', focus: 'heading' });
    },
    [decode],
  );

  useEffect(() => {
    document.title = PAGE_TITLE;
    const requests = request;
    if (viewForHash(canCrypto, 'none').screen === 'decoding') {
      void decodeHash(++requests.current);
    }

    // Another link tapped in this tab: start again from nothing, match hidden.
    const onHashChange = () => {
      const id = ++requests.current;
      revealedOnce.current = false;
      setGeneration((g) => g + 1);
      const next = viewForHash(canCrypto, 'heading');
      setView(next);
      if (next.screen === 'decoding') void decodeHash(id);
    };
    // Browsers can restore this page as it was on Back: hide the match before leaving.
    // flushSync, because the page may be frozen before a normal update runs.
    const onPageHide = () => {
      flushSync(() =>
        setView((v) =>
          v.screen === 'revealed' ? { screen: 'greeting', payload: v.payload, focus: 'button' } : v,
        ),
      );
    };
    window.addEventListener('hashchange', onHashChange);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('hashchange', onHashChange);
      requests.current++; // drop any decode still in flight
    };
  }, [canCrypto, decodeHash]);

  async function openPasted(text: string): Promise<PasteResult> {
    const id = ++request.current;
    const result = await decode(text);
    if (id !== request.current) return 'opened'; // a link was opened meanwhile; that wins
    if (!result.ok) {
      if (result.error === 'multiple') return 'multiple';
      if (result.error !== 'unsupported') return 'bad';
      setView({ screen: 'unsupported', focus: 'heading' });
      return 'opened';
    }
    // Same address as opening the link, so a reload works. replaceState fires no hashchange.
    try {
      window.history.replaceState(null, '', `${REVEAL_PATH}#${result.ticket}`);
    } catch {
      // Some restricted browsers refuse. Only reloading is affected, so still show the ticket.
    }
    revealedOnce.current = false;
    setView({ screen: 'greeting', payload: result.payload, focus: 'heading' });
    return 'opened';
  }

  /** Swaps between greeting and match, ignoring the second half of a double-tap. */
  function swap(next: View) {
    const elapsed = Date.now() - swappedAt.current;
    if (elapsed >= 0 && elapsed < DOUBLE_TAP_MS) return;
    swappedAt.current = Date.now();
    if (next.screen === 'revealed') revealedOnce.current = true;
    setView(next);
  }

  switch (view.screen) {
    case 'decoding':
      return (
        <main className="page" aria-busy="true">
          <header className="masthead">
            <h1>Secret Santa</h1>
          </header>
        </main>
      );
    case 'unsupported':
      return <UnsupportedScreen focusHeading={view.focus === 'heading'} />;
    case 'paste':
      return (
        <PasteScreen
          key={generation}
          reason={view.reason}
          focusHeading={view.focus === 'heading'}
          onSubmit={openPasted}
        />
      );
    case 'greeting': {
      const { payload } = view;
      return (
        <GreetingScreen
          from={payload.from}
          group={payload.group}
          focus={view.focus}
          onReveal={() => {
            swap({ screen: 'revealed', payload, animate: !revealedOnce.current });
          }}
        />
      );
    }
    case 'revealed': {
      const { payload } = view;
      return (
        <RevealScreen
          to={payload.to}
          hints={payload.hints}
          animate={view.animate}
          onHide={() => swap({ screen: 'greeting', payload, focus: 'button' })}
        />
      );
    }
  }
}
