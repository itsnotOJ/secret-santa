import { useLayoutEffect, useId, useRef, useState, type FormEvent } from 'react';

/** none: nothing to open (came from "/" or a bare /r). bad-link: the link's ticket didn't open. */
export type PasteReason = 'none' | 'bad-link';

export type PasteResult = 'opened' | 'bad' | 'multiple';

const ERRORS = {
  bad: "That doesn't look like a full ticket. Copy the whole message again and paste it here.",
  multiple: 'That has more than one ticket in it. Paste only the newest message.',
};

interface Props {
  reason: PasteReason;
  /** Move focus to the heading on arrival (not on first page load). */
  focusHeading: boolean;
  onSubmit: (text: string) => Promise<PasteResult>;
}

/** Screen E: paste the organiser's message (a whole message, a link or a bare ticket). */
export default function PasteScreen({ reason, focusHeading, onSubmit }: Props) {
  const [text, setText] = useState('');
  const [error, setError] = useState<keyof typeof ERRORS | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const ids = { field: useId(), error: useId() };

  // Not useEffect: that can run after the screen appears, and take focus mid-tap.
  useLayoutEffect(() => {
    if (focusHeading) heading.current?.focus();
  }, [focusHeading]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busyRef.current || text.trim() === '') return;
    busyRef.current = true;
    setBusy(true);
    try {
      const result = await onSubmit(text);
      if (result !== 'opened') {
        setError(result);
        field.current?.focus();
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <main className="page">
      <header className="masthead">
        <h1 ref={heading} tabIndex={-1}>
          Open your Secret Santa
        </h1>
        {reason === 'bad-link' && <p className="notice">Your link didn&apos;t open properly.</p>}
        <p className="masthead__sub">
          Paste the message your organiser sent you. The whole message is fine, or just the link.
        </p>
      </header>

      <form className="tag-card paste" onSubmit={(e) => void submit(e)} noValidate>
        <div className="field">
          <label htmlFor={ids.field}>Your message</label>
          <textarea
            id={ids.field}
            ref={field}
            rows={6}
            value={text}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? ids.error : undefined}
            onChange={(e) => {
              setText(e.target.value);
              setError(null);
            }}
          />
          {error && (
            <p id={ids.error} className="field__error" role="alert">
              {ERRORS[error]}
            </p>
          )}
        </div>
        <button type="submit" className="button button--block" aria-busy={busy || undefined}>
          {busy ? 'Opening…' : 'Open my ticket'}
        </button>
      </form>
    </main>
  );
}
