import { useEffect, useState } from 'react';
import { createStorage, type AppStorage, type Draft, type SavedDraw } from '../lib/storage.ts';
import type { ShareCapable } from '../lib/share.ts';
import { isCryptoSupported } from '../lib/ticket.ts';
import SendScreen from './organiser/SendScreen.tsx';
import SetupScreen from './organiser/SetupScreen.tsx';
import '../styles/organise.css';

type View =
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
 * Organiser flow: Setup (names) -> Send (one message per person).
 * A saved draw reopens straight on Send.
 */
export default function Organise({ storage: injected, nav, cryptoSupported }: Props) {
  const [storage] = useState(() => injected ?? createStorage());
  const [canCrypto] = useState(() => cryptoSupported ?? isCryptoSupported());
  const [view, setView] = useState<View>(() => {
    const draw = storage.loadDraw();
    return draw
      ? { screen: 'send', draw, focus: false, saved: true }
      : { screen: 'setup', draft: storage.loadDraft(), focus: false };
  });

  useEffect(() => {
    document.title = view.screen === 'setup' ? 'Secret Santa' : 'Send messages · Secret Santa';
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
