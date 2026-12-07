import { useLayoutEffect, useRef } from 'react';

interface Props {
  /** Move focus to the heading on arrival (not on first page load). */
  focusHeading: boolean;
}

/** No Web Crypto here (old browser, or not https): pasting wouldn't help either. */
export default function UnsupportedScreen({ focusHeading }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);

  // Not useEffect: that can run after the screen appears, and take focus mid-tap.
  useLayoutEffect(() => {
    if (focusHeading) heading.current?.focus();
  }, [focusHeading]);

  return (
    <main className="page">
      <header className="masthead">
        <h1 ref={heading} tabIndex={-1}>
          Secret Santa
        </h1>
      </header>
      <section className="tag-card">
        <p className="unsupported__text">
          This browser can&apos;t open Secret Santa tickets. Open the link in an up-to-date browser
          such as Chrome or Safari.
        </p>
      </section>
    </main>
  );
}
