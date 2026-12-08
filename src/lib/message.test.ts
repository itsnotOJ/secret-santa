import { describe, expect, it } from 'vitest';
import { buildMessage, buildRevealLink, revealOrigin } from './message.ts';

describe('buildRevealLink', () => {
  it('puts the ticket in the hash of /r', () => {
    expect(buildRevealLink('https://santa.example', 'abc_-123')).toBe(
      'https://santa.example/r#abc_-123',
    );
  });

  it('tolerates a trailing slash on the origin', () => {
    expect(buildRevealLink('https://santa.example/', 'abc')).toBe('https://santa.example/r#abc');
  });
});

describe('revealOrigin', () => {
  it('uses the site URL even when the page is a preview or a LAN address', () => {
    expect(revealOrigin('https://santa.example', 'https://santa-git-x.vercel.app')).toBe(
      'https://santa.example',
    );
    expect(revealOrigin('https://santa.example', 'http://192.168.1.5:5173')).toBe(
      'https://santa.example',
    );
  });

  it("falls back to the page's origin when no site URL is set", () => {
    expect(revealOrigin('', 'http://localhost:5173')).toBe('http://localhost:5173');
  });
});

describe('buildMessage', () => {
  it('matches the template exactly', () => {
    expect(
      buildMessage({ group: 'Office 2026', name: 'Ann', link: 'https://santa.example/r#t' }),
    ).toBe(
      "🎅 Secret Santa · Office 2026\nHi Ann! Tap to see who you're buying for:\nhttps://santa.example/r#t\n\nKeep it secret 🤫",
    );
  });

  it('drops the group part when there is no group name', () => {
    const text = buildMessage({ group: '  ', name: 'Ann', link: 'L' });
    expect(text.split('\n')[0]).toBe('🎅 Secret Santa');
  });

  it('keeps the link on its own line so chat apps make it tappable', () => {
    const lines = buildMessage({ group: '', name: 'Zoë 🎄', link: 'https://x.example/r#t' }).split(
      '\n',
    );
    expect(lines[1]).toBe("Hi Zoë 🎄! Tap to see who you're buying for:");
    expect(lines[2]).toBe('https://x.example/r#t');
  });
});
