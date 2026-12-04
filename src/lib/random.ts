/**
 * Cryptographically secure random helpers. Math.random is banned in this
 * project (an ESLint rule enforces it); everything random goes through here.
 */

/** Returns a uniform random integer in [0, maxExclusive). */
export type RandomInt = (maxExclusive: number) => number;

const UINT32_RANGE = 2 ** 32;

/**
 * Uniform random integer in [0, maxExclusive) using crypto.getRandomValues.
 * Uses rejection sampling so there is no modulo bias.
 */
export const secureRandomInt: RandomInt = (maxExclusive) => {
  if (!Number.isInteger(maxExclusive) || maxExclusive < 1 || maxExclusive > UINT32_RANGE) {
    throw new RangeError(`maxExclusive must be an integer in [1, 2^32], got ${maxExclusive}`);
  }
  // Largest multiple of maxExclusive that fits in 2^32; values at or above it are rejected.
  const limit = UINT32_RANGE - (UINT32_RANGE % maxExclusive);
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    const value = buf[0] as number;
    if (value < limit) return value % maxExclusive;
  }
};

/** Fills a new byte array of the given length with secure random bytes. */
export function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(length));
}
