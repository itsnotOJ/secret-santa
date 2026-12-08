import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDraw } from './organise.ts';
import { decodeTicket } from './ticket.ts';

const people = [
  { name: 'Ann', hints: 'books' },
  { name: 'Ben', hints: '' },
  { name: 'Cy', hints: 'tea' },
  { name: 'Dee', hints: '' },
];

describe('createDraw', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('makes one unsent entry per person, in input order, with a draw id', async () => {
    const result = await createDraw('Office', people);
    if (!result.ok) throw new Error(result.error);
    const { draw } = result;
    expect(draw.groupName).toBe('Office');
    expect(draw.id).toMatch(/^[0-9a-f]{16}$/);
    expect(draw.entries.map((e) => e.name)).toEqual(['Ann', 'Ben', 'Cy', 'Dee']);
    expect(draw.entries.every((e) => !e.sent)).toBe(true);
  });

  it("each ticket decodes to that person's match with the receiver's hints, never themselves", async () => {
    const result = await createDraw('Office', people);
    if (!result.ok) throw new Error(result.error);
    const receivers = new Set<string>();
    for (const entry of result.draw.entries) {
      const decoded = await decodeTicket(entry.ticket);
      if (!decoded.ok) throw new Error(decoded.error);
      const { from, to, hints, group } = decoded.payload;
      expect(from).toBe(entry.name);
      expect(to).not.toBe(from);
      expect(hints).toBe(people.find((p) => p.name === to)?.hints);
      expect(group).toBe('Office');
      receivers.add(to);
    }
    expect(receivers.size).toBe(people.length);
  });

  it('keeps the plain-text pairings out of the saved draw', async () => {
    const result = await createDraw('Office', people);
    if (!result.ok) throw new Error(result.error);
    expect(Object.keys(result.draw).sort()).toEqual(['createdAt', 'entries', 'groupName', 'id']);
    for (const entry of result.draw.entries) {
      expect(Object.keys(entry).sort()).toEqual(['name', 'sent', 'ticket']);
    }
  });

  it('returns unsupported when Web Crypto is missing', async () => {
    const real = globalThis.crypto;
    vi.stubGlobal('crypto', { getRandomValues: real.getRandomValues.bind(real) });
    expect(await createDraw('', people)).toEqual({ ok: false, error: 'unsupported' });
  });
});
