import { describe, expect, it } from 'vitest';
import {
  MAX_HINTS_LENGTH,
  MAX_NAME_LENGTH,
  MAX_PARTICIPANTS,
  MIN_PARTICIPANTS,
  cleanHints,
  cleanName,
  drawMatches,
  nameKey,
  sattolo,
  textLength,
  validateGroupName,
  validateParticipants,
  type Participant,
  type ParticipantInput,
} from './draw.ts';
import { secureRandomInt } from './random.ts';

const people = (n: number): Participant[] =>
  Array.from({ length: n }, (_, i) => ({ name: `Person ${i + 1}`, hints: `hint ${i + 1}` }));

const inputs = (...names: string[]): ParticipantInput[] =>
  names.map((name) => ({ name, hints: '' }));

/** Length of the cycle that starts at 0. A single loop covers all n. */
function cycleLength(p: number[]): number {
  let len = 0;
  let i = 0;
  do {
    i = p[i] as number;
    len++;
  } while (i !== 0 && len <= p.length);
  return len;
}

describe('secureRandomInt', () => {
  it('stays in range', () => {
    for (let i = 0; i < 2000; i++) {
      const v = secureRandomInt(7);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(7);
      expect(Number.isInteger(v)).toBe(true);
    }
  });

  it('rejects bad bounds', () => {
    expect(() => secureRandomInt(0)).toThrow(RangeError);
    expect(() => secureRandomInt(1.5)).toThrow(RangeError);
  });
});

describe('sattolo', () => {
  it('always produces one single loop with no fixed points (1,000 runs, n = 3..50)', () => {
    for (let run = 0; run < 1000; run++) {
      const n = MIN_PARTICIPANTS + (run % (MAX_PARTICIPANTS - MIN_PARTICIPANTS + 1));
      const p = sattolo(n);
      expect(p).toHaveLength(n);
      expect(new Set(p).size).toBe(n); // a permutation
      p.forEach((to, from) => expect(to).not.toBe(from));
      expect(cycleLength(p)).toBe(n);
    }
  });

  it('is roughly uniform over the (n-1)! cycles for n = 4', () => {
    const counts = new Map<string, number>();
    const runs = 6000;
    for (let i = 0; i < runs; i++) {
      const key = sattolo(4).join('');
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    expect(counts.size).toBe(6); // (4-1)! = 6 possible single loops
    for (const count of counts.values()) {
      // expected 1000 each; generous bounds keep the test from flaking
      expect(count).toBeGreaterThan(800);
      expect(count).toBeLessThan(1200);
    }
  });

  it('uses the injected random source and never picks j = i', () => {
    const calls: number[] = [];
    const p = sattolo(5, (max) => {
      calls.push(max);
      return 0;
    });
    expect(calls).toEqual([4, 3, 2, 1]);
    expect(cycleLength(p)).toBe(5);
  });

  it('rejects n < 2', () => {
    expect(() => sattolo(1)).toThrow(RangeError);
    expect(() => sattolo(0)).toThrow(RangeError);
  });
});

describe('drawMatches', () => {
  it('everyone gives once, receives once, never to themselves (1,000 runs, 3..50 names)', () => {
    for (let run = 0; run < 1000; run++) {
      const n = MIN_PARTICIPANTS + (run % (MAX_PARTICIPANTS - MIN_PARTICIPANTS + 1));
      const group = people(n);
      const result = drawMatches(group);

      expect(result.map((a) => a.from)).toEqual(group.map((p) => p.name));
      expect(new Set(result.map((a) => a.to)).size).toBe(n);
      for (const a of result) {
        expect(a.to).not.toBe(a.from);
        const receiver = group.find((p) => p.name === a.to);
        expect(a.hints).toBe(receiver?.hints);
      }

      // single loop: following "gives to" from the first person visits everyone
      const next = new Map(result.map((a) => [a.from, a.to]));
      const seen = new Set<string>();
      let cur = group[0]?.name as string;
      while (!seen.has(cur)) {
        seen.add(cur);
        cur = next.get(cur) as string;
      }
      expect(seen.size).toBe(n);
    }
  });

  it('refuses fewer than the minimum', () => {
    expect(() => drawMatches(people(2))).toThrow(RangeError);
  });
});

describe('name cleaning', () => {
  it('trims, collapses whitespace and normalises', () => {
    expect(cleanName('  Ann   Marie \t')).toBe('Ann Marie');
    expect(cleanName('José')).toBe('José'); // combining accent -> NFC
  });

  it('compares case-insensitively', () => {
    expect(nameKey(' ANN ')).toBe(nameKey('ann'));
    expect(nameKey('JOSÉ')).toBe(nameKey('josé'));
  });

  it('collapses pasted tabs and line breaks before stripping, so words stay apart', () => {
    expect(cleanName('Mary\tJane')).toBe('Mary Jane');
    expect(cleanName('Mary\r\nJane')).toBe('Mary Jane');
  });

  it('strips invisible characters that make look-alike names', () => {
    expect(cleanName('Ann\u200B')).toBe('Ann'); // zero-width space
    expect(cleanName('\u202Enna')).toBe('nna'); // right-to-left override
    expect(cleanName('\uFEFFAnn\u00AD')).toBe('Ann'); // BOM, soft hyphen
    expect(cleanName('Ali\u200F')).toBe('Ali'); // right-to-left mark
    expect(cleanName('Ali\u2060\u061C')).toBe('Ali');
    expect(cleanName('A \u200B B')).toBe('A B'); // no double space left behind
    expect(nameKey('Ali\u200E')).toBe(nameKey('ali'));
  });

  it('turns a name made only of blank-looking fillers into an empty name', () => {
    expect(cleanName('\u3164\u3164')).toBe('');
    expect(cleanName('\u115F\u1160\u180E')).toBe('');
  });

  it('keeps ZWNJ (Persian, Indic names), ZWJ emoji and flag emoji', () => {
    const persian = '\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645';
    expect(cleanName(persian)).toBe(persian);
    const family = 'Fam \u{1F468}\u200D\u{1F469}\u200D\u{1F467}';
    expect(cleanName(family)).toBe(family);
    const england = '\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}';
    expect(cleanName(`${england} Tom`)).toBe(`${england} Tom`);
  });

  it('counts emoji as one character', () => {
    expect(textLength('🎁')).toBe(1);
    expect(textLength('ab🎄')).toBe(3);
  });
});

describe('hint cleaning', () => {
  it('keeps line breaks, normalising CRLF and lone CR', () => {
    expect(cleanHints('books\nsocks')).toBe('books\nsocks');
    expect(cleanHints('books\r\nsocks\rtea')).toBe('books\nsocks\ntea');
  });

  it('turns tabs into spaces instead of merging words', () => {
    expect(cleanHints('a\tb')).toBe('a b');
  });

  it('strips hidden characters but keeps direction marks', () => {
    expect(cleanHints('jazz\u200B\u202E')).toBe('jazz');
    expect(cleanHints('book \u200F\u0639\u0631\u0628\u064A')).toBe(
      'book \u200F\u0639\u0631\u0628\u064A',
    );
  });
});

describe('validateParticipants', () => {
  it('accepts a valid list and returns cleaned values', () => {
    const result = validateParticipants([
      { name: '  Ann ', hints: '  books  ' },
      { name: 'Ben', hints: '' },
      { name: 'Chioma 🎄', hints: 'socks\nand tea' },
    ]);
    expect(result).toEqual({
      ok: true,
      participants: [
        { name: 'Ann', hints: 'books' },
        { name: 'Ben', hints: '' },
        { name: 'Chioma 🎄', hints: 'socks\nand tea' },
      ],
    });
  });

  it('needs at least 3 people', () => {
    const result = validateParticipants(inputs('Ann', 'Ben'));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors).toContainEqual({ code: 'too_few', min: 3, count: 2 });
  });

  it('allows at most 50 people', () => {
    const fifty = Array.from({ length: 50 }, (_, i) => `P${i}`);
    expect(validateParticipants(inputs(...fifty)).ok).toBe(true);
    const result = validateParticipants(inputs(...fifty, 'One more'));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors).toContainEqual({ code: 'too_many', max: 50, count: 51 });
  });

  it('flags empty and whitespace-only names', () => {
    const result = validateParticipants(inputs('Ann', '   ', 'Ben'));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors).toEqual([{ code: 'name_empty', index: 1 }]);
  });

  it('flags duplicates ignoring case and surrounding spaces', () => {
    const result = validateParticipants(inputs('Ann', 'Ben', ' ann ', 'BEN'));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors).toEqual([
        { code: 'name_duplicate', index: 2, duplicateOf: 0 },
        { code: 'name_duplicate', index: 3, duplicateOf: 1 },
      ]);
    }
  });

  it('enforces the 40-character name limit (after trimming)', () => {
    const ok = 'a'.repeat(MAX_NAME_LENGTH);
    expect(validateParticipants(inputs(`  ${ok}  `, 'Ben', 'Cy')).ok).toBe(true);
    const result = validateParticipants(inputs(ok + 'b', 'Ben', 'Cy'));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors).toEqual([{ code: 'name_too_long', index: 0, max: 40 }]);
    }
  });

  it('enforces the 200-character hints limit', () => {
    const list = inputs('Ann', 'Ben', 'Cy');
    list[1] = { name: 'Ben', hints: 'x'.repeat(MAX_HINTS_LENGTH) };
    expect(validateParticipants(list).ok).toBe(true);
    list[1] = { name: 'Ben', hints: 'x'.repeat(MAX_HINTS_LENGTH + 1) };
    const result = validateParticipants(list);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors).toEqual([{ code: 'hints_too_long', index: 1, max: 200 }]);
    }
  });

  it('reports every problem at once', () => {
    const result = validateParticipants([
      { name: '', hints: '' },
      { name: 'x'.repeat(41), hints: 'y'.repeat(201) },
    ]);
    expect(result.ok).toBe(false);
    if (!result.ok)
      expect(result.errors.map((e) => e.code)).toEqual([
        'too_few',
        'name_empty',
        'name_too_long',
        'hints_too_long',
      ]);
  });
});

describe('validateGroupName', () => {
  it('allows empty and up to 60 characters', () => {
    expect(validateGroupName('')).toBeNull();
    expect(validateGroupName('a'.repeat(60))).toBeNull();
    expect(validateGroupName('a'.repeat(61))).toEqual({ code: 'group_too_long', max: 60 });
  });
});
