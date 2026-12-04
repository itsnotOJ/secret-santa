import { describe, expect, it } from 'vitest';
import {
  STORAGE_KEYS,
  createStorage,
  defaultStore,
  type Draft,
  type KeyValueStore,
  type SavedDraw,
} from './storage.ts';

function fakeStore(initial: Record<string, string> = {}): KeyValueStore & {
  data: Map<string, string>;
} {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

const throwingStore: KeyValueStore = {
  getItem: () => {
    throw new Error('SecurityError');
  },
  setItem: () => {
    throw new Error('QuotaExceededError');
  },
  removeItem: () => {
    throw new Error('SecurityError');
  },
};

const draft: Draft = {
  groupName: 'Office',
  participants: [
    { name: 'Ann', hints: 'books' },
    { name: 'Ben', hints: '' },
  ],
};

const draw: SavedDraw = {
  groupName: 'Office',
  createdAt: 1_765_000_000_000,
  entries: [
    { name: 'Ann', ticket: 'tA', sent: false },
    { name: 'Ben', ticket: 'tB', sent: true },
  ],
};

describe('storage', () => {
  it('uses versioned keys', () => {
    expect(STORAGE_KEYS.draft).toBe('secret-santa:v1:draft');
    expect(STORAGE_KEYS.draw).toBe('secret-santa:v1:draw');
  });

  it('round-trips a draft and a draw', () => {
    const s = createStorage(fakeStore());
    expect(s.loadDraft()).toBeNull();
    expect(s.loadDraw()).toBeNull();
    expect(s.saveDraft(draft)).toBe(true);
    expect(s.saveDraw(draw)).toBe(true);
    expect(s.loadDraft()).toEqual(draft);
    expect(s.loadDraw()).toEqual(draw);
  });

  it('clears individually and all at once', () => {
    const store = fakeStore();
    const s = createStorage(store);
    s.saveDraft(draft);
    s.saveDraw(draw);
    s.clearDraw();
    expect(s.loadDraw()).toBeNull();
    expect(s.loadDraft()).toEqual(draft);
    s.saveDraw(draw);
    s.clearAll();
    expect(store.data.size).toBe(0);
  });

  it('drops corrupt JSON instead of throwing', () => {
    const store = fakeStore({ [STORAGE_KEYS.draft]: '{not json' });
    const s = createStorage(store);
    expect(s.loadDraft()).toBeNull();
    expect(store.data.has(STORAGE_KEYS.draft)).toBe(false);
  });

  it('drops data with the wrong shape', () => {
    const store = fakeStore({
      [STORAGE_KEYS.draft]: JSON.stringify({ groupName: 'x', participants: [{ name: 1 }] }),
      [STORAGE_KEYS.draw]: JSON.stringify({ ...draw, createdAt: 'yesterday' }),
    });
    const s = createStorage(store);
    expect(s.loadDraft()).toBeNull();
    expect(s.loadDraw()).toBeNull();
    expect(store.data.size).toBe(0);
  });

  it('never throws when storage itself is broken', () => {
    const s = createStorage(throwingStore);
    expect(s.loadDraft()).toBeNull();
    expect(s.saveDraft(draft)).toBe(false);
    expect(() => s.clearAll()).not.toThrow();
  });

  it('does not store plain-text pairings in the saved draw', () => {
    const store = fakeStore();
    createStorage(store).saveDraw(draw);
    const saved = JSON.parse(store.data.get(STORAGE_KEYS.draw) as string);
    expect(Object.keys(saved.entries[0]).sort()).toEqual(['name', 'sent', 'ticket']);
  });

  it('falls back to memory when localStorage is unavailable', () => {
    // Node test environment: no working localStorage, so we get a memory store.
    const store = defaultStore();
    store.setItem('k', 'v');
    expect(store.getItem('k')).toBe('v');
  });
});
