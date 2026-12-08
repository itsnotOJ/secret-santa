/**
 * Tickets: the encrypted payload in each participant's link (/r#<ticket>).
 *
 * Format (then base64url, no padding):
 *   key (16 bytes) | iv (12 bytes) | AES-128-GCM ciphertext + 16-byte tag
 *
 * The key travels inside the ticket, so this is NOT secrecy against anyone
 * holding the link. It only stops the organiser seeing who got whom by
 * glancing at a link. AES-GCM's tag means a tampered or truncated ticket
 * fails to decrypt instead of showing a wrong name.
 */
import { MAX_GROUP_NAME_LENGTH, MAX_HINTS_LENGTH, MAX_NAME_LENGTH, textLength } from './draw.ts';
import { randomBytes } from './random.ts';

export interface TicketPayload {
  v: 1;
  /** The participant who opens the link. */
  from: string;
  /** The person they are buying for. */
  to: string;
  /** The receiver's gift hints ('' if none). */
  hints: string;
  /** Group name ('' if none). */
  group: string;
}

export type TicketError =
  /** Not valid base64url, or too short to be a ticket. */
  | 'malformed'
  /** Decryption failed (wrong, tampered or truncated) or the contents are not a valid ticket. */
  | 'invalid'
  /** This browser has no Web Crypto (old browser, or a page not served over https). */
  | 'unsupported';

export type DecodeResult = { ok: true; payload: TicketPayload } | { ok: false; error: TicketError };
export type EncodeResult = { ok: true; ticket: string } | { ok: false; error: 'unsupported' };

/**
 * Web Crypto's subtle API only exists in secure contexts (https or localhost).
 * Opening the dev server over http://<LAN IP> on a phone is the usual way to hit this.
 */
export function isCryptoSupported(): boolean {
  return typeof globalThis.crypto?.subtle?.encrypt === 'function';
}

const KEY_BYTES = 16;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const MIN_TICKET_BYTES = KEY_BYTES + IV_BYTES + TAG_BYTES + 1;
/** Smallest possible ticket in base64url characters; used by extractTicketCandidates. */
export const MIN_TICKET_CHARS = Math.ceil((MIN_TICKET_BYTES * 4) / 3);

const BASE64URL_RE = /^[A-Za-z0-9_-]*$/;

// ---------------------------------------------------------------------------
// base64url

export function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Strict decoder: returns null for any character outside the alphabet or an impossible length. */
export function fromBase64Url(text: string): Uint8Array<ArrayBuffer> | null {
  if (!BASE64URL_RE.test(text) || text.length % 4 === 1) return null;
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/');
  try {
    const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// encode / decode

async function importKey(raw: Uint8Array<ArrayBuffer>, usage: KeyUsage): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, [usage]);
}

/**
 * Encrypts a payload into a ticket string, using a fresh random key and IV. Tries again if the
 * ticket ends in "-" or "_": apps that make links tappable can leave those out of the link.
 */
export async function encodeTicket(payload: TicketPayload): Promise<EncodeResult> {
  if (!isCryptoSupported()) return { ok: false, error: 'unsupported' };
  const { v, from, to, hints, group } = payload;
  const plaintext = new TextEncoder().encode(JSON.stringify({ v, from, to, hints, group }));
  for (;;) {
    const ticket = await encrypt(plaintext);
    if (/[A-Za-z0-9]$/.test(ticket)) return { ok: true, ticket };
  }
}

async function encrypt(plaintext: Uint8Array<ArrayBuffer>): Promise<string> {
  const key = randomBytes(KEY_BYTES);
  const iv = randomBytes(IV_BYTES);
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      await importKey(key, 'encrypt'),
      plaintext,
    ),
  );
  const out = new Uint8Array(KEY_BYTES + IV_BYTES + cipher.length);
  out.set(key, 0);
  out.set(iv, KEY_BYTES);
  out.set(cipher, KEY_BYTES + IV_BYTES);
  return toBase64Url(out);
}

function isWithin(value: unknown, max: number, allowEmpty: boolean): value is string {
  return typeof value === 'string' && (allowEmpty || value !== '') && textLength(value) <= max;
}

function parsePayload(json: unknown): TicketPayload | null {
  if (typeof json !== 'object' || json === null) return null;
  const o = json as Record<string, unknown>;
  if (
    o.v !== 1 ||
    !isWithin(o.from, MAX_NAME_LENGTH, false) ||
    !isWithin(o.to, MAX_NAME_LENGTH, false) ||
    !isWithin(o.hints, MAX_HINTS_LENGTH, true) ||
    !isWithin(o.group, MAX_GROUP_NAME_LENGTH, true)
  ) {
    return null;
  }
  return { v: 1, from: o.from, to: o.to, hints: o.hints, group: o.group };
}

/** Decrypts a ticket. Never throws: every failure comes back as a friendly error code. */
export async function decodeTicket(ticket: string): Promise<DecodeResult> {
  const bytes = fromBase64Url(ticket.trim());
  if (!bytes || bytes.length < MIN_TICKET_BYTES) return { ok: false, error: 'malformed' };
  if (!isCryptoSupported()) return { ok: false, error: 'unsupported' };

  try {
    const key = await importKey(bytes.slice(0, KEY_BYTES), 'decrypt');
    const iv = bytes.slice(KEY_BYTES, KEY_BYTES + IV_BYTES);
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      bytes.slice(KEY_BYTES + IV_BYTES),
    );
    const text = new TextDecoder('utf-8', { fatal: true }).decode(plain);
    const payload = parsePayload(JSON.parse(text));
    return payload ? { ok: true, payload } : { ok: false, error: 'invalid' };
  } catch {
    return { ok: false, error: 'invalid' };
  }
}

// ---------------------------------------------------------------------------
// extraction from pasted text

const TICKET_CHARS = '[A-Za-z0-9_-]';
const LINK_TICKET_RE = new RegExp(`/r/?#(${TICKET_CHARS}{${MIN_TICKET_CHARS},})`, 'g');
const HASH_TICKET_RE = new RegExp(`#(${TICKET_CHARS}{${MIN_TICKET_CHARS},})`, 'g');
// Greedy, so it always takes a whole run. No lookbehind: Safari before 16.4 can't parse
// it, and the page would be blank instead of showing the "unsupported" message.
const BARE_TICKET_RE = new RegExp(`(${TICKET_CHARS}{${MIN_TICKET_CHARS},})`, 'g');
/** Any reveal link, even one cut short: used to spot a paste holding several messages. */
const ANY_LINK_RE = new RegExp(`/r/?#(${TICKET_CHARS}*)`, 'g');

/**
 * Pulls ticket candidates out of anything pasted: a whole message, a link
 * or a bare ticket. Most likely first (reveal links, then any #fragment,
 * then bare tokens), without duplicates. Callers try each with decodeTicket.
 */
export function extractTicketCandidates(text: string): string[] {
  const found: string[] = [];
  for (const re of [LINK_TICKET_RE, HASH_TICKET_RE, BARE_TICKET_RE]) {
    for (const match of text.matchAll(re)) {
      const candidate = match[1];
      if (candidate && !found.includes(candidate)) found.push(candidate);
    }
  }
  return found;
}

export type PastedDecodeResult =
  | { ok: true; payload: TicketPayload; ticket: string }
  /** multiple: several different tickets, and guessing could show an outdated match. */
  | { ok: false; error: TicketError | 'multiple' };

/**
 * Finds the one ticket in the pasted text that decodes, and returns it with its
 * payload (so the caller can put it in the URL hash). Refuses to pick between
 * different tickets, including when one of the links is cut short.
 */
export async function decodeFromPastedText(text: string): Promise<PastedDecodeResult> {
  const candidates = extractTicketCandidates(text);
  if (candidates.length === 0) return { ok: false, error: 'malformed' };
  // Checked once up front so a later junk candidate can't hide the real cause.
  if (!isCryptoSupported()) return { ok: false, error: 'unsupported' };
  const links = new Set([...text.matchAll(ANY_LINK_RE)].map((match) => match[1]));
  if (links.size > 1) return { ok: false, error: 'multiple' };
  let found: PastedDecodeResult | null = null;
  let error: TicketError = 'malformed';
  for (const candidate of candidates) {
    const result = await decodeTicket(candidate);
    if (!result.ok) error = result.error;
    else if (found) return { ok: false, error: 'multiple' };
    else found = { ok: true, payload: result.payload, ticket: candidate };
  }
  return found ?? { ok: false, error };
}
