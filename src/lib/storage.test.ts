import { describe, expect, it } from 'vitest';
import {
  STORAGE_KEYS,
  createStorage,
  defaultStore,
  newDrawId,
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
  id: 'd1',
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

  it('falls back to memory when localStorage is unavailable, and says so', () => {
    // Node test environment: no working localStorage, so we get a memory store.
    const { store, persistent } = defaultStore();
    store.setItem('k', 'v');
    expect(store.getItem('k')).toBe('v');
    expect(persistent).toBe(false);
    expect(createStorage().persistent).toBe(false);
  });

  it('reports persistent storage for a working store', () => {
    expect(createStorage(fakeStore()).persistent).toBe(true);
  });

  it('drops a saved draw without an id', () => {
    const noId: Partial<SavedDraw> = { ...draw };
    delete noId.id;
    const store = fakeStore({ [STORAGE_KEYS.draw]: JSON.stringify(noId) });
    expect(createStorage(store).loadDraw()).toBeNull();
  });

  it('makes distinct 16-hex-character draw ids', () => {
    const a = newDrawId();
    expect(a).toMatch(/^[0-9a-f]{16}$/);
    expect(newDrawId()).not.toBe(a);
  });

  describe('markSent', () => {
    it('marks one person sent in the current draw', () => {
      const s = createStorage(fakeStore());
      s.saveDraw(draw);
      expect(s.markSent('d1', 'Ann')).toBe('saved');
      expect(s.loadDraw()?.entries.map((e) => e.sent)).toEqual([true, true]);
    });

    it('changes nothing when the saved draw is newer (stale tab)', () => {
      const store = fakeStore();
      const oldTab = createStorage(store);
      const newTab = createStorage(store);
      oldTab.saveDraw(draw);
      newTab.saveDraw({ ...draw, id: 'd2', entries: [{ name: 'Ann', ticket: 'x', sent: false }] });
      expect(oldTab.markSent('d1', 'Ann')).toBe('stale');
      expect(newTab.loadDraw()?.entries[0]?.sent).toBe(false);
    });

    it('is stale with no saved draw or an unknown name', () => {
      const s = createStorage(fakeStore());
      expect(s.markSent('d1', 'Ann')).toBe('stale');
      s.saveDraw(draw);
      expect(s.markSent('d1', 'Zed')).toBe('stale');
    });

    it('reports a failed write', () => {
      const store = fakeStore();
      createStorage(store).saveDraw(draw);
      store.setItem = () => {
        throw new Error('QuotaExceededError');
      };
      expect(createStorage(store).markSent('d1', 'Ann')).toBe('failed');
    });
  });

  describe('loadDraftForEdit', () => {
    it('prefers the kept draft (hints included)', () => {
      const s = createStorage(fakeStore());
      s.saveDraft(draft);
      s.saveDraw(draw);
      expect(s.loadDraftForEdit()).toEqual(draft);
    });

    it("falls back to the draw's names with empty hints", () => {
      const s = createStorage(fakeStore());
      s.saveDraw(draw);
      expect(s.loadDraftForEdit()).toEqual({
        groupName: 'Office',
        participants: [
          { name: 'Ann', hints: '' },
          { name: 'Ben', hints: '' },
        ],
      });
    });

    it('is null with nothing saved', () => {
      expect(createStorage(fakeStore()).loadDraftForEdit()).toBeNull();
    });
  });
});
