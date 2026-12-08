import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MIN_TICKET_CHARS,
  decodeFromPastedText,
  decodeTicket,
  encodeTicket,
  isCryptoSupported,
  extractTicketCandidates,
  fromBase64Url,
  toBase64Url,
  type TicketPayload,
} from './ticket.ts';
import { buildMessage, buildRevealLink } from './message.ts';

const sample: TicketPayload = {
  v: 1,
  from: 'Ann',
  to: 'Ben',
  hints: 'Likes jazz and dark chocolate',
  group: 'Office 2026',
};

/** Encodes and unwraps, failing the test if Web Crypto is unavailable. */
async function encode(payload: TicketPayload): Promise<string> {
  const result = await encodeTicket(payload);
  if (!result.ok) throw new Error(result.error);
  return result.ticket;
}

const extractTicket = (text: string) => extractTicketCandidates(text)[0] ?? null;

/** Flips one bit in the decoded bytes at the given offset and re-encodes. */
function flipBit(ticket: string, offset: number): string {
  const bytes = fromBase64Url(ticket) as Uint8Array;
  bytes[offset] = (bytes[offset] as number) ^ 0x01;
  return toBase64Url(bytes);
}

describe('base64url', () => {
  it('round-trips all byte values', () => {
    const bytes = Uint8Array.from({ length: 256 }, (_, i) => i);
    const text = toBase64Url(bytes);
    expect(text).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(fromBase64Url(text)).toEqual(bytes);
  });

  it('rejects characters outside the alphabet and impossible lengths', () => {
    expect(fromBase64Url('abc+')).toBeNull();
    expect(fromBase64Url('abc/')).toBeNull();
    expect(fromBase64Url('abc=')).toBeNull();
    expect(fromBase64Url('abcde')).toBeNull(); // length % 4 === 1
  });
});

describe('encodeTicket / decodeTicket', () => {
  it('round-trips a payload', async () => {
    const ticket = await encode(sample);
    expect(ticket).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(await decodeTicket(ticket)).toEqual({ ok: true, payload: sample });
  });

  // Sent links can't be reissued: if this fails, the change breaks every link already out there.
  it('still opens a v1 ticket made by an earlier build', async () => {
    const ticket =
      'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaG78MdY01fprNca8ymOUdyX9U0larFIAEnb_pa3QJJz2PurBPS_KEwT6vyb6tqfA7evPC0wfbpMmHHmUPjKXfIP43O3eGX0DnTvMJiNJDNd3SNAXNFOg';
    expect(await decodeTicket(ticket)).toEqual({
      ok: true,
      payload: { v: 1, from: 'Ann', to: 'Ben', hints: 'Likes jazz', group: 'Office' },
    });
  });

  it('never ends in "-" or "_", which some apps leave out of a tappable link', async () => {
    // 28 bytes of key and IV plus 17 here: the last byte decides the last character.
    const cipher = (last: number) => new Uint8Array(17).fill(0xff).with(16, last).buffer;
    const encrypt = vi
      .spyOn(crypto.subtle, 'encrypt')
      .mockResolvedValueOnce(cipher(0xfe)) // "-"
      .mockResolvedValueOnce(cipher(0xff)) // "_"
      .mockResolvedValueOnce(cipher(0xc0)); // "A"
    const ticket = await encode(sample);
    expect(encrypt).toHaveBeenCalledTimes(3);
    encrypt.mockRestore();
    expect(ticket.slice(-1)).toBe('A');
  });

  it('round-trips emoji at every length limit', async () => {
    const payload: TicketPayload = {
      v: 1,
      from: '🎄'.repeat(40),
      to: '🎅'.repeat(40),
      hints: '🎁'.repeat(200),
      group: '🎅'.repeat(60),
    };
    expect(await decodeTicket(await encode(payload))).toEqual({ ok: true, payload });
  });

  it('round-trips unicode names, emoji and line breaks', async () => {
    const payload: TicketPayload = {
      v: 1,
      from: 'Zoë 🎅',
      to: 'Adébáyọ̀ 李雷',
      hints: '🎁 Books — not socks!\n¡Ñandú! 👨‍👩‍👧',
      group: 'Família ❤️',
    };
    expect(await decodeTicket(await encode(payload))).toEqual({ ok: true, payload });
  });

  it('round-trips an empty group and empty hints', async () => {
    const payload: TicketPayload = { ...sample, hints: '', group: '' };
    expect(await decodeTicket(await encode(payload))).toEqual({ ok: true, payload });
  });

  it('uses a fresh key and IV every time', async () => {
    const a = await encode(sample);
    const b = await encode(sample);
    expect(a).not.toBe(b);
    const ba = fromBase64Url(a) as Uint8Array;
    const bb = fromBase64Url(b) as Uint8Array;
    expect(ba.slice(0, 16)).not.toEqual(bb.slice(0, 16)); // key
    expect(ba.slice(16, 28)).not.toEqual(bb.slice(16, 28)); // iv
  });

  it('does not contain the names in readable form', async () => {
    const ticket = await encode(sample);
    const decoded = new TextDecoder().decode(fromBase64Url(ticket) as Uint8Array);
    expect(decoded).not.toContain('Ann');
    expect(decoded).not.toContain('Ben');
    expect(ticket).not.toContain(btoa('Ben').replace(/=+$/, ''));
  });

  it('fails cleanly when any part is tampered with', async () => {
    const ticket = await encode(sample);
    const length = (fromBase64Url(ticket) as Uint8Array).length;
    // key, iv, first ciphertext byte, last (tag) byte
    for (const offset of [0, 15, 16, 27, 28, length - 1]) {
      expect(await decodeTicket(flipBit(ticket, offset))).toEqual({ ok: false, error: 'invalid' });
    }
  });

  it('fails cleanly when truncated', async () => {
    const ticket = await encode(sample);
    // drop whole bytes from the end (4 chars = 3 bytes keeps the base64 valid)
    expect(await decodeTicket(ticket.slice(0, -4))).toEqual({ ok: false, error: 'invalid' });
    // so short it can't be a ticket at all
    expect(await decodeTicket(ticket.slice(0, 40))).toEqual({ ok: false, error: 'malformed' });
  });

  it('fails cleanly on junk', async () => {
    for (const junk of ['', '   ', 'hello world', '!!!!', 'a'.repeat(5), 'A'.repeat(200)]) {
      const result = await decodeTicket(junk);
      expect(result.ok).toBe(false);
    }
  });

  it('rejects a well-encrypted payload with the wrong shape', async () => {
    // Encrypt something that is valid AES-GCM but not a valid ticket.
    const key = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const cryptoKey = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']);
    const encryptJson = async (value: unknown) => {
      const plain = new TextEncoder().encode(JSON.stringify(value));
      const cipher = new Uint8Array(
        await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, cryptoKey, plain),
      );
      return toBase64Url(new Uint8Array([...key, ...iv, ...cipher]));
    };
    expect((await decodeTicket(await encryptJson(sample))).ok).toBe(true);
    for (const bad of [
      { ...sample, v: 2 },
      { ...sample, to: '' },
      { ...sample, from: 42 },
      { ...sample, hints: 'x'.repeat(201) },
      { ...sample, to: 'x'.repeat(41) },
      'just a string',
      null,
    ]) {
      expect(await decodeTicket(await encryptJson(bad))).toEqual({ ok: false, error: 'invalid' });
    }
  });

  it('keeps tickets a sensible size for links', async () => {
    const ticket = await encode({
      v: 1,
      from: 'a'.repeat(40),
      to: 'b'.repeat(40),
      hints: 'c'.repeat(200),
      group: 'd'.repeat(60),
    });
    expect(ticket.length).toBeLessThan(600);
  });
});

describe('extractTicket', () => {
  it('finds the ticket in a full pasted message', async () => {
    const ticket = await encode(sample);
    const message = buildMessage({
      group: 'Office 2026',
      name: 'Ann',
      link: buildRevealLink('https://santa.example', ticket),
    });
    expect(extractTicket(message)).toBe(ticket);
    expect(await decodeFromPastedText(message)).toEqual({ ok: true, payload: sample, ticket });
  });

  it('finds the ticket in a bare link, with or without the trailing slash', async () => {
    const ticket = await encode(sample);
    expect(extractTicket(`https://santa.example/r#${ticket}`)).toBe(ticket);
    expect(extractTicket(`https://santa.example/r/#${ticket}`)).toBe(ticket);
  });

  it('finds a bare ticket, with surrounding whitespace', async () => {
    const ticket = await encode(sample);
    expect(extractTicket(ticket)).toBe(ticket);
    expect(extractTicket(`\n   ${ticket}  \n`)).toBe(ticket);
  });

  it('copes with messy forwarded text and punctuation around the link', async () => {
    const ticket = await encode(sample);
    const link = `https://santa.example/r#${ticket}`;
    const messy = [
      `[04/12/2026, 09:14] Organiser: here you go (${link}).`,
      `Forwarded: "${link}"`,
      `<${link}>`,
      `link:${link}!!`,
    ];
    for (const text of messy) {
      expect(extractTicket(text)).toBe(ticket);
      expect((await decodeFromPastedText(text)).ok).toBe(true);
    }
  });

  it('prefers the reveal link over other long tokens', async () => {
    const ticket = await encode(sample);
    const noise = 'Z'.repeat(MIN_TICKET_CHARS + 10);
    const text = `ref ${noise} and https://santa.example/r#${ticket}`;
    expect(extractTicketCandidates(text)[0]).toBe(ticket);
    expect(await decodeFromPastedText(text)).toEqual({ ok: true, payload: sample, ticket });
  });

  it('falls back to later candidates when the first does not decode', async () => {
    const ticket = await encode(sample);
    const decoy = 'Q'.repeat(MIN_TICKET_CHARS + 4);
    expect(await decodeFromPastedText(`${decoy}\n${ticket}`)).toEqual({
      ok: true,
      payload: sample,
      ticket,
    });
  });

  it('refuses to choose between different tickets, even if one link is cut short', async () => {
    const old = await encode(sample);
    const newer = await encode({ ...sample, to: 'Dee' });
    const link = (t: string) => buildRevealLink('https://santa.example', t);
    const multiple = { ok: false, error: 'multiple' };
    expect(await decodeFromPastedText(`${link(old)}\n${link(newer)}`)).toEqual(multiple);
    expect(await decodeFromPastedText(`${link(old)}\n${link(newer.slice(0, 20))}`)).toEqual(
      multiple,
    );
    expect(await decodeFromPastedText(`${old} ${newer}`)).toEqual(multiple);
    expect((await decodeFromPastedText(`${link(old)}\n${link(old)}`)).ok).toBe(true);
  });

  it('returns nothing useful for text without a ticket', async () => {
    expect(extractTicket('Merry Christmas! See you on Friday.')).toBeNull();
    expect(extractTicket('https://santa.example/r#short')).toBeNull();
    expect(await decodeFromPastedText('no ticket here')).toEqual({
      ok: false,
      error: 'malformed',
    });
  });

  it('reports a tampered ticket inside a message as invalid', async () => {
    const ticket = flipBit(await encode(sample), 30);
    expect(await decodeFromPastedText(`https://santa.example/r#${ticket}`)).toEqual({
      ok: false,
      error: 'invalid',
    });
  });
});

describe('without Web Crypto (non-secure context)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** Keeps getRandomValues (available everywhere) but removes subtle, like http:// pages. */
  function removeSubtle() {
    const real = globalThis.crypto;
    vi.stubGlobal('crypto', { getRandomValues: real.getRandomValues.bind(real) });
  }

  it('reports supported in the test environment', () => {
    expect(isCryptoSupported()).toBe(true);
  });

  it('encodeTicket returns unsupported instead of throwing', async () => {
    removeSubtle();
    expect(isCryptoSupported()).toBe(false);
    expect(await encodeTicket(sample)).toEqual({ ok: false, error: 'unsupported' });
  });

  it('decodeTicket says unsupported for a valid ticket, not invalid', async () => {
    const ticket = await encode(sample);
    removeSubtle();
    expect(await decodeTicket(ticket)).toEqual({ ok: false, error: 'unsupported' });
  });

  it('decodeTicket still says malformed for junk', async () => {
    removeSubtle();
    expect(await decodeTicket('abc')).toEqual({ ok: false, error: 'malformed' });
  });

  it('decodeFromPastedText is not masked by a later junk candidate', async () => {
    const ticket = await encode(sample);
    removeSubtle();
    const pasted = `${buildRevealLink('https://x.app', ticket)} and ${'A'.repeat(61)}`;
    expect(await decodeFromPastedText(pasted)).toEqual({ ok: false, error: 'unsupported' });
  });
});
