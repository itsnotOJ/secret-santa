/**
 * Turns a validated list of people into a saved draw: match, encrypt one
 * ticket per person, and wrap it with a fresh storage-only id. The plain
 * pairings never leave this function.
 */
import { drawMatches, type Participant } from './draw.ts';
import type { RandomInt } from './random.ts';
import { newDrawId, type SavedDraw } from './storage.ts';
import { encodeTicket } from './ticket.ts';

export type CreateDrawResult = { ok: true; draw: SavedDraw } | { ok: false; error: 'unsupported' };

export async function createDraw(
  groupName: string,
  participants: readonly Participant[],
  randomInt?: RandomInt,
): Promise<CreateDrawResult> {
  const matches = drawMatches(participants, randomInt);
  const entries: SavedDraw['entries'] = [];
  for (const match of matches) {
    const result = await encodeTicket({ v: 1, ...match, group: groupName });
    if (!result.ok) return result;
    entries.push({ name: match.from, ticket: result.ticket, sent: false });
  }
  return { ok: true, draw: { id: newDrawId(), groupName, createdAt: Date.now(), entries } };
}
