import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  MAX_GROUP_NAME_LENGTH,
  MAX_HINTS_LENGTH,
  MAX_PARTICIPANTS,
  MIN_PARTICIPANTS,
  cleanGroupName,
  cleanHints,
  cleanName,
  textLength,
  validateGroupName,
  validateParticipants,
  type ValidationError,
} from '../../lib/draw.ts';
import { createDraw } from '../../lib/organise.ts';
import { REVEAL_PATH } from '../../lib/routes.ts';
import type { AppStorage, Draft, SavedDraw } from '../../lib/storage.ts';
import StorageNotice from './StorageNotice.tsx';
import { useTimedReset } from './useTimedReset.ts';

interface Person {
  /** Local key for React and focus management; never saved. */
  id: number;
  name: string;
  hints: string;
}

interface Removed {
  person: Person;
  index: number;
}

/** Counters appear this close to a limit. */
const HINTS_COUNTER_FROM = 180;
const GROUP_COUNTER_FROM = 50;
const UNDO_MS = 5000;

let lastId = 0;
const nextId = () => ++lastId;

function nameError(error: ValidationError, name: string): string | null {
  switch (error.code) {
    case 'name_duplicate':
      return `${name} is already on the list. Add an initial to tell them apart.`;
    case 'name_too_long':
      return `Names can be up to ${error.max} characters.`;
    case 'name_empty':
      return 'This name is empty. Remove it.';
    default:
      return null;
  }
}

function counterText(count: number, problems: boolean): string {
  if (count < MIN_PARTICIPANTS) {
    const missing = MIN_PARTICIPANTS - count;
    return `Add ${missing} more ${missing === 1 ? 'person' : 'people'} to shuffle`;
  }
  return problems ? `${count} people · fix the marked fields` : `${count} people · ready`;
}

interface Props {
  storage: AppStorage;
  initialDraft: Draft | null;
  cryptoSupported: boolean;
  /** Move focus to the add input on mount (after "Edit & reshuffle" or "New draw"). */
  focusAddOnMount: boolean;
  /** `saved` is false when writing the draw to storage failed. */
  onShuffled: (draw: SavedDraw, saved: boolean) => void;
}

export default function SetupScreen({
  storage,
  initialDraft,
  cryptoSupported,
  focusAddOnMount,
  onShuffled,
}: Props) {
  const [groupName, setGroupName] = useState(initialDraft?.groupName ?? '');
  const [people, setPeople] = useState<Person[]>(() =>
    (initialDraft?.participants ?? []).map((p) => ({ id: nextId(), ...p })),
  );
  const [newName, setNewName] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [openHints, setOpenHints] = useState<ReadonlySet<number>>(
    () => new Set(people.filter((p) => p.hints !== '').map((p) => p.id)),
  );
  const [removed, setRemoved] = useState<Removed | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [busy, setBusy] = useState(false);
  const [cryptoFailed, setCryptoFailed] = useState(false);

  const addInput = useRef<HTMLInputElement>(null);
  const removeButtons = useRef(new Map<number, HTMLButtonElement>());
  const hintFields = useRef(new Map<number, HTMLTextAreaElement>());
  /** Where focus goes after the next render: a person's remove button, or the add input. */
  const pendingFocus = useRef<number | 'add' | null>(null);
  const pendingHintFocus = useRef<number | null>(null);
  const shuffling = useRef(false);

  const ids = {
    group: useId(),
    groupHelp: useId(),
    add: useId(),
    addHelp: useId(),
    counter: useId(),
  };

  useEffect(() => {
    if (focusAddOnMount) addInput.current?.focus();
  }, [focusAddOnMount]);

  // Autosave the draft on every change.
  useEffect(() => {
    storage.saveDraft({
      groupName,
      participants: people.map(({ name, hints }) => ({ name, hints })),
    });
  }, [storage, groupName, people]);

  useEffect(() => {
    const target = pendingFocus.current;
    pendingFocus.current = null;
    if (target === 'add') addInput.current?.focus();
    else if (target !== null) removeButtons.current.get(target)?.focus();
  }, [people]);

  useEffect(() => {
    const target = pendingHintFocus.current;
    pendingHintFocus.current = null;
    if (target !== null) hintFields.current.get(target)?.focus();
  }, [openHints]);

  const undoTimer = useTimedReset(removed, UNDO_MS, () => setRemoved(null));

  const validation = useMemo(() => validateParticipants(people), [people]);
  const groupError = validateGroupName(groupName);
  const errorsByIndex = useMemo(() => {
    const map = new Map<number, ValidationError[]>();
    if (!validation.ok) {
      for (const error of validation.errors) {
        if (!('index' in error)) continue;
        map.set(error.index, [...(map.get(error.index) ?? []), error]);
      }
    }
    return map;
  }, [validation]);

  const enoughPeople = people.length >= MIN_PARTICIPANTS;
  // Any validation error beyond "too few" (shown as its own count) blocks Shuffle.
  const fieldProblems = (enoughPeople && !validation.ok) || groupError !== null;
  const canCrypto = cryptoSupported && !cryptoFailed;
  const ready = enoughPeople && validation.ok && !groupError && canCrypto && !busy;
  const full = people.length >= MAX_PARTICIPANTS;
  const groupLength = textLength(cleanGroupName(groupName));

  function add(event: FormEvent) {
    event.preventDefault();
    const name = cleanName(newName);
    if (name === '' || full) return;
    const check = validateParticipants([...people, { name, hints: '' }]);
    const error = check.ok
      ? undefined
      : check.errors.find((e) => 'index' in e && e.index === people.length);
    // Name the person already on the list ("Ann"), not what was typed ("ann").
    const shownName =
      error?.code === 'name_duplicate' ? (people[error.duplicateOf]?.name ?? name) : name;
    const message = error ? nameError(error, shownName) : null;
    if (message) {
      setAddError(message);
      addInput.current?.focus();
      return;
    }
    setPeople([...people, { id: nextId(), name, hints: '' }]);
    setNewName('');
    setAddError(null);
    setAnnouncement(`Added ${name}.`);
    pendingFocus.current = 'add';
  }

  function remove(person: Person) {
    const index = people.indexOf(person);
    const next = people.filter((p) => p !== person);
    setPeople(next);
    setRemoved({ person, index }); // the toast announces it
    pendingFocus.current = (next[index] ?? next[index - 1])?.id ?? 'add';
  }

  function undo() {
    if (!removed || full) return;
    const { person, index } = removed;
    const next = [...people];
    next.splice(Math.min(index, next.length), 0, person);
    setPeople(next);
    setRemoved(null);
    setAnnouncement(`${person.name} is back on the list.`);
    pendingFocus.current = person.id;
  }

  function setHints(person: Person, hints: string) {
    setPeople(people.map((p) => (p === person ? { ...p, hints } : p)));
  }

  function openHintsFor(person: Person) {
    pendingHintFocus.current = person.id;
    setOpenHints(new Set(openHints).add(person.id));
  }

  async function shuffle() {
    // A ref, not just state: two taps in one frame both see busy === false.
    if (!ready || !validation.ok || shuffling.current) return;
    // Typed but never added: shuffling now would quietly leave that person out.
    if (cleanName(newName) !== '') {
      setAddError(addError ?? "This name isn't on the list yet. Tap Add, or clear the box.");
      addInput.current?.focus();
      return;
    }
    shuffling.current = true;
    setBusy(true);
    let result: Awaited<ReturnType<typeof createDraw>>;
    try {
      result = await createDraw(cleanGroupName(groupName), validation.participants);
    } catch {
      result = { ok: false, error: 'unsupported' }; // Web Crypto threw mid-draw
    }
    if (!result.ok) {
      shuffling.current = false;
      setBusy(false);
      setCryptoFailed(true);
      return;
    }
    onShuffled(result.draw, storage.saveDraw(result.draw));
  }

  const groupDescribedBy = [
    groupError ? ids.groupHelp : null,
    groupLength >= GROUP_COUNTER_FROM ? `${ids.groupHelp}-count` : null,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <main className="page page--with-bar">
      <header className="masthead">
        <h1>Secret Santa</h1>
        <p className="masthead__sub">Run a gift draw for any group from your phone. No sign-ups.</p>
        {/* Without storage, leaving this page would lose every name: use a new tab. */}
        <a
          className="masthead__link"
          href={REVEAL_PATH}
          {...(storage.persistent ? {} : { target: '_blank', rel: 'noopener' })}
        >
          Got a Secret Santa message?
        </a>
      </header>

      {!storage.persistent && <StorageNotice />}

      <section className="setup" aria-label="Who's taking part">
        <div className="tag-card">
          <div className="field">
            <label htmlFor={ids.group}>
              Group name <span className="field__optional">(optional)</span>
            </label>
            <input
              id={ids.group}
              type="text"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="e.g. Office party"
              autoComplete="off"
              aria-invalid={groupError ? true : undefined}
              aria-describedby={groupDescribedBy || undefined}
            />
            {groupLength >= GROUP_COUNTER_FROM && (
              <p id={`${ids.groupHelp}-count`} className="field__count">
                {`${groupLength}/${MAX_GROUP_NAME_LENGTH}`}
              </p>
            )}
            {groupError && (
              <p id={ids.groupHelp} className="field__error" role="alert">
                Group names can be up to {MAX_GROUP_NAME_LENGTH} characters.
              </p>
            )}
          </div>

          <form className="field" onSubmit={add} noValidate>
            <label htmlFor={ids.add}>Add a name</label>
            <div className="add-row">
              <input
                ref={addInput}
                id={ids.add}
                type="text"
                value={newName}
                onChange={(e) => {
                  setNewName(e.target.value);
                  setAddError(null);
                }}
                disabled={full}
                autoComplete="off"
                enterKeyHint="done"
                aria-invalid={addError ? true : undefined}
                aria-describedby={ids.addHelp}
              />
              <button type="submit" className="button" disabled={full}>
                Add
              </button>
            </div>
            <p
              id={ids.addHelp}
              className={addError ? 'field__error' : 'field__hint'}
              aria-live="polite"
            >
              {addError ?? (full ? `${MAX_PARTICIPANTS} people is the maximum.` : '')}
            </p>
          </form>

          {people.length === 0 && (
            <p className="empty">
              Add everyone taking part, including yourself. Names stay on this phone.
            </p>
          )}
        </div>

        {people.length > 0 && (
          <ul className="people" aria-label="People taking part">
            {people.map((person, index) => {
              const errors = errorsByIndex.get(index) ?? [];
              const nameMessages = errors
                .map((e) => nameError(e, person.name))
                .filter((m): m is string => m !== null);
              const hintsTooLong = errors.some((e) => e.code === 'hints_too_long');
              const hintsLength = textLength(cleanHints(person.hints));
              const hintsOpen = openHints.has(person.id) || person.hints !== '';
              const hintsId = `${ids.add}-hints-${person.id}`;
              return (
                <li key={person.id} className="gift-tag">
                  <div className="gift-tag__head">
                    <span translate="no" className="gift-tag__name">
                      {person.name}
                    </span>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`Remove ${person.name}`}
                      ref={(el) => {
                        if (el) removeButtons.current.set(person.id, el);
                        else removeButtons.current.delete(person.id);
                      }}
                      onClick={() => remove(person)}
                    >
                      ×
                    </button>
                  </div>
                  {nameMessages.map((m) => (
                    <p key={m} className="field__error">
                      {m}
                    </p>
                  ))}
                  {hintsOpen ? (
                    <div className="gift-tag__hints">
                      <label htmlFor={hintsId} className="gift-tag__hints-label">
                        Gift hints <span className="visually-hidden">for {person.name}</span>
                      </label>
                      <textarea
                        id={hintsId}
                        ref={(el) => {
                          if (el) hintFields.current.set(person.id, el);
                          else hintFields.current.delete(person.id);
                        }}
                        rows={2}
                        value={person.hints}
                        onChange={(e) => setHints(person, e.target.value)}
                        placeholder="Likes, sizes, no-gos"
                        aria-invalid={hintsTooLong ? true : undefined}
                        aria-describedby={
                          hintsLength >= HINTS_COUNTER_FROM ? `${hintsId}-count` : undefined
                        }
                      />
                      {hintsLength >= HINTS_COUNTER_FROM && (
                        <p
                          id={`${hintsId}-count`}
                          className={hintsTooLong ? 'field__error' : 'field__count'}
                          aria-live={hintsTooLong ? 'polite' : 'off'}
                        >
                          {`${hintsLength}/${MAX_HINTS_LENGTH}${hintsTooLong ? ` · hints can be up to ${MAX_HINTS_LENGTH} characters` : ''}`}
                        </p>
                      )}
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="text-button"
                      aria-expanded="false"
                      aria-label={`Add gift hints for ${person.name}`}
                      onClick={() => openHintsFor(person)}
                    >
                      + Add gift hints
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {removed && (
        <div className="toast" role="status" {...undoTimer}>
          <span>{`Removed ${removed.person.name}`}</span>
          {!full && (
            <button type="button" className="text-button" onClick={undo}>
              Undo
            </button>
          )}
        </div>
      )}

      <p className="visually-hidden" aria-live="polite">
        {announcement}
      </p>

      <div className="action-bar">
        {!canCrypto && (
          <p className="notice notice--inline" role="note">
            This browser can&apos;t make secret links. Open this page with https:// or in an
            up-to-date browser.
          </p>
        )}
        <p id={ids.counter} className="action-bar__count">
          {counterText(people.length, fieldProblems)}
        </p>
        <button
          type="button"
          className="button button--block"
          aria-disabled={ready ? undefined : true}
          aria-describedby={ids.counter}
          aria-busy={busy || undefined}
          onClick={() => void shuffle()}
        >
          {busy ? 'Shuffling…' : 'Shuffle & match'}
        </button>
      </div>
    </main>
  );
}
