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

/** Returns localStorage if it actually works, otherwise an in-memory store. */
export function defaultStore(): KeyValueStore {
  try {
    const ls = globalThis.localStorage;
    const probe = `${PREFIX}probe`;
    ls.setItem(probe, '1');
    ls.removeItem(probe);
    return ls;
  } catch {
    return memoryStore();
  }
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

export function createStorage(store: KeyValueStore = defaultStore()) {
  return {
    loadDraft: (): Draft | null => read(store, STORAGE_KEYS.draft, isDraft),
    saveDraft: (draft: Draft): boolean => write(store, STORAGE_KEYS.draft, draft),
    clearDraft: (): void => remove(store, STORAGE_KEYS.draft),

    loadDraw: (): SavedDraw | null => read(store, STORAGE_KEYS.draw, isSavedDraw),
    saveDraw: (draw: SavedDraw): boolean => write(store, STORAGE_KEYS.draw, draw),
    clearDraw: (): void => remove(store, STORAGE_KEYS.draw),

    /** "New draw": forget everything. */
    clearAll: (): void => {
      remove(store, STORAGE_KEYS.draft);
      remove(store, STORAGE_KEYS.draw);
    },
  };
}

export type AppStorage = ReturnType<typeof createStorage>;
