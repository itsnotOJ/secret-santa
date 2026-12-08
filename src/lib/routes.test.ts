import { describe, expect, it } from 'vitest';
import { isRevealPath } from './routes.ts';

describe('isRevealPath', () => {
  it('matches /r and /r/ only', () => {
    expect(isRevealPath('/r')).toBe(true);
    expect(isRevealPath('/r/')).toBe(true);
    expect(isRevealPath('/')).toBe(false);
    expect(isRevealPath('/round')).toBe(false);
  });
});
