import { describe, expect, it, vi } from 'vitest';
import { copyText, countsAsSent, shareText, type ShareCapable } from './share.ts';

function domError(name: string): Error {
  const error = new Error(name);
  error.name = name;
  return error;
}

function fakeNav(opts: { share?: () => Promise<void>; copy?: () => Promise<void> }) {
  const writeText = vi.fn(opts.copy ?? (() => Promise.resolve()));
  const nav: ShareCapable = { clipboard: { writeText } };
  if (opts.share) nav.share = vi.fn(opts.share);
  return { nav, writeText };
}

describe('shareText', () => {
  it('uses the share sheet when available', async () => {
    const { nav, writeText } = fakeNav({ share: () => Promise.resolve() });
    expect(await shareText('hi', nav)).toBe('shared');
    expect(nav.share).toHaveBeenCalledWith({ text: 'hi' });
    expect(writeText).not.toHaveBeenCalled();
  });

  it('does nothing when the user cancels the share sheet', async () => {
    const { nav, writeText } = fakeNav({ share: () => Promise.reject(domError('AbortError')) });
    expect(await shareText('hi', nav)).toBe('cancelled');
    expect(writeText).not.toHaveBeenCalled();
  });

  it('copies instead when sharing fails for another reason', async () => {
    const { nav, writeText } = fakeNav({
      share: () => Promise.reject(domError('NotAllowedError')),
    });
    expect(await shareText('hi', nav)).toBe('copied');
    expect(writeText).toHaveBeenCalledWith('hi');
  });

  it('copies when there is no share sheet', async () => {
    const { nav } = fakeNav({});
    expect(await shareText('hi', nav)).toBe('copied');
  });

  it('fails when neither works', async () => {
    const { nav } = fakeNav({ copy: () => Promise.reject(domError('NotAllowedError')) });
    expect(await shareText('hi', nav)).toBe('failed');
    expect(await shareText('hi', {})).toBe('failed');
  });
});

describe('copyText', () => {
  it('copies, or fails without a clipboard', async () => {
    expect(await copyText('hi', fakeNav({}).nav)).toBe('copied');
    expect(await copyText('hi', {})).toBe('failed');
  });
});

describe('countsAsSent', () => {
  it('counts shared and copied only', () => {
    expect(countsAsSent('shared')).toBe(true);
    expect(countsAsSent('copied')).toBe(true);
    expect(countsAsSent('cancelled')).toBe(false);
    expect(countsAsSent('failed')).toBe(false);
  });
});
