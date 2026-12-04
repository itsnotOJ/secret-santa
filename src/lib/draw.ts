/**
 * Participant validation and Secret Santa matching. Pure functions only:
 * no DOM, no storage. Randomness is injectable for tests.
 */
import { secureRandomInt, type RandomInt } from './random.ts';

export const MIN_PARTICIPANTS = 3;
export const MAX_PARTICIPANTS = 50;
export const MAX_NAME_LENGTH = 40;
export const MAX_HINTS_LENGTH = 200;
export const MAX_GROUP_NAME_LENGTH = 60;

export interface ParticipantInput {
  name: string;
  hints: string;
}

export interface Participant {
  /** Cleaned display name (trimmed, NFC, inner whitespace collapsed). */
  name: string;
  /** Cleaned gift hints (trimmed, NFC). May be empty. */
  hints: string;
}

export interface Assignment {
  /** The giver. */
  from: string;
  /** The person the giver buys for. */
  to: string;
  /** The receiver's gift hints. */
  hints: string;
}

export type ValidationError =
  | { code: 'too_few'; min: number; count: number }
  | { code: 'too_many'; max: number; count: number }
  | { code: 'name_empty'; index: number }
  | { code: 'name_too_long'; index: number; max: number }
  | { code: 'name_duplicate'; index: number; duplicateOf: number }
  | { code: 'hints_too_long'; index: number; max: number }
  | { code: 'group_too_long'; max: number };

export type ValidationResult =
  { ok: true; participants: Participant[] } | { ok: false; errors: ValidationError[] };

/** Length in Unicode code points, so an emoji counts once rather than as two UTF-16 units. */
export function textLength(value: string): number {
  return [...value].length;
}

/** Trims, normalises to NFC and collapses runs of whitespace to a single space. */
export function cleanName(raw: string): string {
  return raw.normalize('NFC').trim().replace(/\s+/gu, ' ');
}

/** Trims and normalises to NFC. Line breaks inside hints are kept. */
export function cleanHints(raw: string): string {
  return raw.normalize('NFC').trim();
}

/** Trims, normalises to NFC and collapses whitespace. */
export function cleanGroupName(raw: string): string {
  return cleanName(raw);
}

/** Key used for the case-insensitive uniqueness check. */
export function nameKey(name: string): string {
  return cleanName(name).toLowerCase();
}

export function validateGroupName(raw: string): ValidationError | null {
  return textLength(cleanGroupName(raw)) > MAX_GROUP_NAME_LENGTH
    ? { code: 'group_too_long', max: MAX_GROUP_NAME_LENGTH }
    : null;
}

/**
 * Cleans and validates the participant list. Returns every problem found,
 * not just the first, so the UI can mark all bad rows at once.
 */
export function validateParticipants(inputs: readonly ParticipantInput[]): ValidationResult {
  const errors: ValidationError[] = [];
  const participants: Participant[] = inputs.map((input) => ({
    name: cleanName(input.name),
    hints: cleanHints(input.hints),
  }));

  if (participants.length < MIN_PARTICIPANTS) {
    errors.push({ code: 'too_few', min: MIN_PARTICIPANTS, count: participants.length });
  }
  if (participants.length > MAX_PARTICIPANTS) {
    errors.push({ code: 'too_many', max: MAX_PARTICIPANTS, count: participants.length });
  }

  const firstIndexByKey = new Map<string, number>();
  participants.forEach((p, index) => {
    if (p.name === '') {
      errors.push({ code: 'name_empty', index });
    } else {
      if (textLength(p.name) > MAX_NAME_LENGTH) {
        errors.push({ code: 'name_too_long', index, max: MAX_NAME_LENGTH });
      }
      const key = nameKey(p.name);
      const firstIndex = firstIndexByKey.get(key);
      if (firstIndex === undefined) {
        firstIndexByKey.set(key, index);
      } else {
        errors.push({ code: 'name_duplicate', index, duplicateOf: firstIndex });
      }
    }
    if (textLength(p.hints) > MAX_HINTS_LENGTH) {
      errors.push({ code: 'hints_too_long', index, max: MAX_HINTS_LENGTH });
    }
  });

  return errors.length === 0 ? { ok: true, participants } : { ok: false, errors };
}

/**
 * Sattolo's algorithm: a uniformly random cyclic permutation of 0..n-1.
 * The result is one single loop, so p[i] !== i for every i (n >= 2) and
 * following p from any index visits every index before returning.
 */
export function sattolo(n: number, randomInt: RandomInt = secureRandomInt): number[] {
  if (!Number.isInteger(n) || n < 2) {
    throw new RangeError(`sattolo needs at least 2 items, got ${n}`);
  }
  const p = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = randomInt(i); // 0 <= j < i: never i itself, which is what makes it a single cycle
    const tmp = p[i] as number;
    p[i] = p[j] as number;
    p[j] = tmp;
  }
  return p;
}

/**
 * Matches every participant to one person to buy for. Input must already be
 * validated (see validateParticipants). Output order follows the input order.
 */
export function drawMatches(
  participants: readonly Participant[],
  randomInt: RandomInt = secureRandomInt,
): Assignment[] {
  if (participants.length < MIN_PARTICIPANTS) {
    throw new RangeError(`Need at least ${MIN_PARTICIPANTS} participants`);
  }
  const p = sattolo(participants.length, randomInt);
  return participants.map((giver, i) => {
    const receiver = participants[p[i] as number] as Participant;
    return { from: giver.name, to: receiver.name, hints: receiver.hints };
  });
}
