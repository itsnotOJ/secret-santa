import { useLayoutEffect, useId, useRef } from 'react';
import { ignoreHeldEnter } from '../accidentalPress.ts';

interface Props {
  to: string;
  hints: string;
  /** Play the reveal animation (first reveal of this ticket only). */
  animate: boolean;
  onHide: () => void;
}

/** Screen D: who they're buying for. Unmounted on "Hide it", so the name leaves the page. */
export default function RevealScreen({ to, hints, animate, onHide }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  const hintsId = useId();

  // Not useEffect: that can run after the screen appears, and take focus mid-tap.
  useLayoutEffect(() => {
    heading.current?.focus();
  }, []);

  return (
    <main className={animate ? 'page reveal reveal--animate' : 'page reveal'}>
      <section className="gift-tag reveal__card">
        <h1 ref={heading} tabIndex={-1} className="reveal__heading">
          <span className="reveal__lead">You&apos;re the Secret Santa for</span>{' '}
          <span translate="no" className="reveal__name">
            {to}
          </span>
        </h1>
      </section>

      {hints && (
        <section className="tag-card reveal__hints" aria-labelledby={hintsId}>
          <h2 id={hintsId} className="reveal__hints-label">
            Gift hints
          </h2>
          <p translate="no" className="reveal__hints-text">
            {hints}
          </p>
        </section>
      )}

      <button
        type="button"
        className="button button--outline button--block reveal__hide"
        onKeyDown={ignoreHeldEnter}
        onClick={onHide}
      >
        Hide it
      </button>

      <footer className="reveal-footer">
        <p className="reveal-footer__note">
          Got more than one message? The newest one counts. Ask your organiser if unsure.
        </p>
        <a className="reveal-footer__link" href="/">
          Run your own Secret Santa
        </a>
      </footer>
    </main>
  );
}
