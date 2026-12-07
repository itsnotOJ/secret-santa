import { useLayoutEffect, useRef } from 'react';
import { ignoreHeldEnter } from '../accidentalPress.ts';

interface Props {
  from: string;
  group: string;
  /** Where focus goes on arrival: the heading, or the button when back from "Hide it". */
  focus: 'heading' | 'button';
  onReveal: () => void;
}

/** Screen C: says hello and waits for a tap, so nobody sees the match by accident. */
export default function GreetingScreen({ from, group, focus, onReveal }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  // Not useEffect: that can run after the screen appears, and take focus mid-tap.
  useLayoutEffect(() => {
    (focus === 'button' ? button.current : heading.current)?.focus();
  }, [focus]);

  return (
    <main className="page">
      <header className="masthead">
        <h1 ref={heading} tabIndex={-1}>
          Hi, <span translate="no">{from}</span>
        </h1>
        {group && (
          <p translate="no" className="masthead__sub reveal-group">
            {group}
          </p>
        )}
      </header>

      <section className="gift-tag greeting" aria-label="Your match">
        <p className="greeting__warning">Make sure nobody&apos;s looking over your shoulder.</p>
        <button
          ref={button}
          type="button"
          className="button button--block"
          onKeyDown={ignoreHeldEnter}
          onClick={onReveal}
        >
          Reveal my match
        </button>
      </section>
    </main>
  );
}
