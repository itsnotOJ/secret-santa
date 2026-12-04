/**
 * Safe, versioned localStorage for the organiser's phone.
 *
 * - Never throws: private mode, full storage, disabled storage or corrupt
 *   JSON all degrade to "nothing saved" (an in-memory fallback keeps the
 *   current tab working).
 * - Keys carry a version (secret-santa:v1:*). A future format change gets
 *   a new version and can migrate or ignore old keys.
 * - The saved draw holds each person's name and ticket only, NOT the
 *   plain-text pairings, so the organiser can resend links without the
 *   matches sitting readable in storage.
 */
import type { ParticipantInput } from './draw.ts';
import { randomBytes } from './random.ts';

export const STORAGE_VERSION = 1;
const PREFIX = `secret-santa:v${STORAGE_VERSION}:`;
export const STORAGE_KEYS = {
  draft: `${PREFIX}draft`,
  draw: `${PREFIX}draw`,
} as const;

export interface Draft {
  groupName: string;
  participants: ParticipantInput[];
}

export interface DrawEntry {
  /** Who this message goes to (the giver). */
  name: string;
  ticket: string;
  /** Whether the organiser has sent (or copied) this person's message. */
  sent: boolean;
}

export interface SavedDraw {
  /**
   * Random id for this draw, kept in storage only (never in a ticket). A tab
   * still showing an older draw can't mark people sent in a newer one.
   */
  id: string;
  groupName: string;
  /** Epoch milliseconds. */
  createdAt: number;
  entries: DrawEntry[];
}

/** The subset of the Web Storage API we use; lets tests pass a fake. */
export type KeyValueStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function memoryStore(): KeyValueStore {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
}

export interface StoreHandle {
  store: KeyValueStore;
  /** False when we fell back to memory: nothing survives a reload or a closed tab. */
  persistent: boolean;
}

/** Returns localStorage if it actually works, otherwise an in-memory store. */
export function defaultStore(): StoreHandle {
  try {
    const ls = globalThis.localStorage;
    const probe = `${PREFIX}probe`;
    ls.setItem(probe, '1');
    ls.removeItem(probe);
    return { store: ls, persistent: true };
  } catch {
    return { store: memoryStore(), persistent: false };
  }
}

/** A fresh random draw id (16 hex characters). */
export function newDrawId(): string {
  return Array.from(randomBytes(8), (b) => b.toString(16).padStart(2, '0')).join('');
}

// ---------------------------------------------------------------------------
// shape guards

const isString = (v: unknown): v is string => typeof v === 'string';
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

function isParticipantInput(v: unknown): v is ParticipantInput {
  return isRecord(v) && isString(v.name) && isString(v.hints);
}

export function isDraft(v: unknown): v is Draft {
  return (
    isRecord(v) &&
    isString(v.groupName) &&
    Array.isArray(v.participants) &&
    v.participants.every(isParticipantInput)
  );
}

function isDrawEntry(v: unknown): v is DrawEntry {
  return isRecord(v) && isString(v.name) && isString(v.ticket) && typeof v.sent === 'boolean';
}

export function isSavedDraw(v: unknown): v is SavedDraw {
  return (
    isRecord(v) &&
    isString(v.id) &&
    isString(v.groupName) &&
    typeof v.createdAt === 'number' &&
    Number.isFinite(v.createdAt) &&
    Array.isArray(v.entries) &&
    v.entries.every(isDrawEntry)
  );
}

// ---------------------------------------------------------------------------
// generic read/write

function read<T>(store: KeyValueStore, key: string, guard: (v: unknown) => v is T): T | null {
  let raw: string | null;
  try {
    raw = store.getItem(key);
  } catch {
    return null;
  }
  if (raw === null) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (guard(parsed)) return parsed;
  } catch {
    // fall through: corrupt JSON
  }
  remove(store, key); // corrupt or wrong shape: drop it so we don't trip on it again
  return null;
}

/** Returns false if the write failed (e.g. storage full or blocked). */
function write(store: KeyValueStore, key: string, value: unknown): boolean {
  try {
    store.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function remove(store: KeyValueStore, key: string): void {
  try {
    store.removeItem(key);
  } catch {
    // ignore
  }
}

// ---------------------------------------------------------------------------
// public API

/** Result of marking someone sent. 'stale' = the saved draw is not the one shown. */
export type MarkSentResult = 'saved' | 'stale' | 'failed';

/**
 * @param store   defaults to localStorage (or memory if that's unavailable)
 * @param persistent only used with an explicit store (tests); see StoreHandle
 */
export function createStorage(store?: KeyValueStore, persistent = true) {
  const handle: StoreHandle = store ? { store, persistent } : defaultStore();
  const kv = handle.store;
  const loadDraft = (): Draft | null => read(kv, STORAGE_KEYS.draft, isDraft);
  const loadDraw = (): SavedDraw | null => read(kv, STORAGE_KEYS.draw, isSavedDraw);

  return {
    /** False when saves only last until the tab closes (private mode, storage off). */
    persistent: handle.persistent,

    loadDraft,
    saveDraft: (draft: Draft): boolean => write(kv, STORAGE_KEYS.draft, draft),
    clearDraft: (): void => remove(kv, STORAGE_KEYS.draft),

    /**
     * The names to edit after "Edit & reshuffle". The draft is kept while a
     * draw exists, so normally that's it; if the draft is gone, fall back to
     * the draw's names with empty hints (hints only live inside tickets).
     */
    loadDraftForEdit: (): Draft | null => {
      const draft = loadDraft();
      if (draft) return draft;
      const draw = loadDraw();
      if (!draw) return null;
      return {
        groupName: draw.groupName,
        participants: draw.entries.map((e) => ({ name: e.name, hints: '' })),
      };
    },

    loadDraw,
    saveDraw: (draw: SavedDraw): boolean => write(kv, STORAGE_KEYS.draw, draw),
    clearDraw: (): void => remove(kv, STORAGE_KEYS.draw),

    /**
     * Marks one person's message as sent in the saved draw with this id.
     * Re-reads storage first, so an older tab can't overwrite a newer draw.
     */
    markSent: (drawId: string, name: string): MarkSentResult => {
      const draw = loadDraw();
      if (!draw || draw.id !== drawId) return 'stale';
      const index = draw.entries.findIndex((e) => e.name === name);
      if (index === -1) return 'stale';
      const entries = draw.entries.map((e, i) => (i === index ? { ...e, sent: true } : e));
      return write(kv, STORAGE_KEYS.draw, { ...draw, entries }) ? 'saved' : 'failed';
    },

    /** "New draw": forget everything. */
    clearAll: (): void => {
      remove(kv, STORAGE_KEYS.draft);
      remove(kv, STORAGE_KEYS.draw);
    },
  };
}

export type AppStorage = ReturnType<typeof createStorage>;
