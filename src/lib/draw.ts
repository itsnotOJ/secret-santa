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

/**
 * Invisible characters that can disguise text (two names that look identical,
 * text that renders backwards) and have no place in names or hints:
 * C0/C1 controls except line feed, soft hyphen, zero-width space, bidi
 * embeddings/overrides/isolates and the byte-order mark.
 * Kept on purpose: U+200C (ZWNJ, needed in Persian and Indic names) and
 * U+200D (ZWJ, needed for emoji like family groups). Emoji tag characters are
 * kept too (flags such as England's are built from them).
 */
const HIDDEN_RE =
  // eslint-disable-next-line no-control-regex -- stripping control characters is the point
  /[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u00AD\u200B\u202A-\u202E\u2066-\u2069\uFEFF]/gu;

/**
 * Also stripped from names and the group name (but kept in hints, where real
 * mixed-direction text needs them): direction marks LRM/RLM/ALM, invisible
 * operators U+2060 to U+2064, and blank-looking fillers (Hangul fillers,
 * Mongolian vowel separator) that would let a "blank" name pass as unique.
 */
const NAME_HIDDEN_RE = /[\u200E\u200F\u061C\u2060-\u2064\u3164\u115F\u1160\u180E]/gu;

/**
 * Normalises to NFC, collapses whitespace (tabs and line breaks included) to
 * single spaces, strips hidden characters and trims. Whitespace is collapsed
 * before stripping so "Mary<tab>Jane" becomes "Mary Jane", not "MaryJane".
 */
export function cleanName(raw: string): string {
  return raw
    .normalize('NFC')
    .replace(/\s+/gu, ' ')
    .replace(HIDDEN_RE, '')
    .replace(NAME_HIDDEN_RE, '')
    .replace(/ {2,}/g, ' ')
    .trim();
}

/**
 * Normalises to NFC, keeps line breaks (CRLF and lone CR become LF), turns
 * tabs into spaces, strips hidden characters and trims.
 */
export function cleanHints(raw: string): string {
  return raw
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/\t/g, ' ')
    .replace(HIDDEN_RE, '')
    .trim();
}

/** Same rules as a name. */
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
