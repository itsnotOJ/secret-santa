import { useEffect, useState } from 'react';
import { createStorage, type AppStorage, type Draft, type SavedDraw } from '../lib/storage.ts';
import type { ShareCapable } from '../lib/share.ts';
import { isCryptoSupported } from '../lib/ticket.ts';
import CoverScreen from './organiser/CoverScreen.tsx';
import SendScreen from './organiser/SendScreen.tsx';
import SetupScreen from './organiser/SetupScreen.tsx';
import '../styles/organise.css';

type View =
  | { screen: 'cover' }
  | { screen: 'setup'; draft: Draft | null; focus: boolean }
  | { screen: 'send'; draw: SavedDraw; focus: boolean; saved: boolean };

interface Props {
  /** Injected in tests; defaults to localStorage (or memory). */
  storage?: AppStorage | undefined;
  /** Injected in tests; defaults to the browser's navigator. */
  nav?: ShareCapable | undefined;
  cryptoSupported?: boolean | undefined;
}

/**
 * Organiser flow: Cover -> Setup (names) -> Send (one message per person).
 * A saved draw reopens straight on Send, and a started draft on Setup.
 */
export default function Organise({ storage: injected, nav, cryptoSupported }: Props) {
  const [storage] = useState(() => injected ?? createStorage());
  const [canCrypto] = useState(() => cryptoSupported ?? isCryptoSupported());
  const [view, setView] = useState<View>(() => {
    const draw = storage.loadDraw();
    if (draw) return { screen: 'send', draw, focus: false, saved: true };
    const draft = storage.loadDraft();
    // Setup saves an empty draft as soon as it opens, so that doesn't count as started.
    const started = draft !== null && (draft.groupName !== '' || draft.participants.length > 0);
    return started ? { screen: 'setup', draft, focus: false } : { screen: 'cover' };
  });

  useEffect(() => {
    document.title = view.screen === 'send' ? 'Send messages · Secret Santa' : 'Secret Santa';
  }, [view.screen]);

  /**
   * Another tab may have replaced the draw this tab shows. Clearing storage
   * then would delete that newer draw, so show it instead.
   */
  function switchedToNewerDraw(shown: SavedDraw, shownSaved: boolean): boolean {
    // A draw that never reached storage can't tell whether what's stored is newer.
    if (!shownSaved) return false;
    const current = storage.loadDraw();
    if (!current || current.id === shown.id) return false;
    setView({ screen: 'send', draw: current, focus: true, saved: true });
    return true;
  }

  if (view.screen === 'cover') {
    return <CoverScreen onStart={() => setView({ screen: 'setup', draft: null, focus: true })} />;
  }

  if (view.screen === 'send') {
    return (
      <SendScreen
        key={view.draw.id}
        draw={view.draw}
        storage={storage}
        nav={nav ?? navigator}
        siteUrl={__SITE_URL__}
        focusHeadingOnMount={view.focus}
        saved={view.saved}
        onEdit={() => {
          if (switchedToNewerDraw(view.draw, view.saved)) return;
          const draft = storage.loadDraftForEdit(view.draw);
          storage.clearDraw();
          setView({ screen: 'setup', draft, focus: true });
        }}
        onNewDraw={() => {
          if (switchedToNewerDraw(view.draw, view.saved)) return;
          storage.clearAll();
          setView({ screen: 'setup', draft: null, focus: true });
        }}
      />
    );
  }

  return (
    <SetupScreen
      storage={storage}
      initialDraft={view.draft}
      cryptoSupported={canCrypto}
      focusAddOnMount={view.focus}
      onShuffled={(draw, saved) => setView({ screen: 'send', draw, focus: true, saved })}
    />
  );
}
