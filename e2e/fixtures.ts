import { expect, test as base, type BrowserContext, type Page } from '@playwright/test';
import { encodeTicket, type TicketPayload } from '../src/lib/ticket.ts';

interface Person {
  name: string;
  hints?: string;
}

export interface Revealed {
  recipient: string;
  /** null when the hints card isn't shown. */
  hints: string | null;
}

const GOOGLE_FONTS = /^https:\/\/fonts\.(googleapis|gstatic)\.com\//;

/** WebKit on Linux reports each <link rel="preconnect"> that works. */
const PRECONNECTED = /^Successfully preconnected to https:\/\/fonts\.(googleapis|gstatic)\.com\/$/;

/**
 * Collects anything the page prints or throws. The app should never print at all. A font that
 * fails to load is the network's doing, not the app's, so that doesn't count.
 */
function watchConsole(context: BrowserContext, into: string[]) {
  context.on('console', (message) => {
    if (GOOGLE_FONTS.test(message.location().url) || PRECONNECTED.test(message.text())) return;
    into.push(`${message.type()}: ${message.text()}`);
  });
  context.on('dialog', (dialog) => {
    into.push(`dialog: ${dialog.type()}`);
    void dialog.dismiss();
  });
  context.on('weberror', (error) => into.push(`uncaught: ${error.error().message}`));
}

/** Keeps tests off the network: pages get an empty font stylesheet and use the fallback fonts. */
async function skipFonts(context: BrowserContext) {
  await context.route(GOOGLE_FONTS, (route) =>
    route.fulfill({
      contentType: 'text/css',
      body: '',
      headers: { 'access-control-allow-origin': '*' },
    }),
  );
}

export interface TestOptions {
  /** Load the real Google Fonts, for tests that measure text or run on the live site. */
  realFonts: boolean;
}

/**
 * `test` with two additions: every test fails if its page prints to the console, throws or opens
 * a dialog, and `openFresh` opens a page the way another person's phone would, sharing nothing with the first.
 */
export const test = base.extend<
  TestOptions & {
    consoleOutput: string[];
    openFresh: (path: string) => Promise<Page>;
  }
>({
  realFonts: [false, { option: true }],
  consoleOutput: [
    async ({ context, realFonts }, provide) => {
      if (!realFonts) await skipFonts(context);
      const output: string[] = [];
      watchConsole(context, output);
      await provide(output);
      expect(output, 'console output').toEqual([]);
    },
    { auto: true },
  ],
  openFresh: async ({ browser, consoleOutput, realFonts }, provide) => {
    const opened: BrowserContext[] = [];
    await provide(async (path) => {
      const context = await browser.newContext(); // the project's device, with empty storage
      opened.push(context);
      if (!realFonts) await skipFonts(context);
      watchConsole(context, consoleOutput);
      const page = await context.newPage();
      await page.goto(path);
      return page;
    });
    await Promise.all(opened.map((context) => context.close()));
  },
});

export { expect };

/**
 * No share sheet, so Send copies. Copies are recorded in the page, because parallel tests share
 * the computer's clipboard: only one test, in one project, may use the `real` one.
 */
export async function useClipboard(context: BrowserContext, { real = false } = {}) {
  if (real) await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await context.addInitScript((useReal) => {
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    if (useReal) return;
    let text = '';
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (value: string) => void (text = value),
        readText: async () => text,
      },
    });
  }, real);
}

async function readClipboard(page: Page): Promise<string> {
  const text = await page.evaluate(() => navigator.clipboard.readText());
  // The Windows clipboard changes line breaks.
  return text.replace(/\r\n/g, '\n');
}

/** A new organiser's way in: the cover, then Setup. */
export async function openSetup(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start now' }).click();
  await expect(page.getByLabel('Add a name')).toBeFocused();
}

export async function addPeople(page: Page, people: readonly Person[]) {
  for (const { name, hints } of people) {
    await page.getByLabel('Add a name').fill(name);
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    if (hints) {
      await page.getByRole('button', { name: `Add gift hints for ${name}`, exact: true }).click();
      await page.getByLabel(`Gift hints for ${name}`, { exact: true }).fill(hints);
    }
  }
}

export function shuffleButton(page: Page) {
  return page.getByRole('button', { name: 'Shuffle & match' });
}

/** Screen A to Screen B. */
export async function shuffle(page: Page) {
  await shuffleButton(page).click();
  await expect(page.getByText(/^\d+ of \d+ sent$/)).toBeVisible();
}

/** Taps a footer button, checks the warning, then confirms later than a double-tap would. */
export async function tapAndConfirm(page: Page, name: string, warning: RegExp) {
  await page.getByRole('button', { name }).click();
  await expect(page.getByText(warning)).toBeVisible();
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Tap again to confirm' }).click();
}

/** Copies one person's message and returns what reached the clipboard. */
export async function copyMessage(page: Page, name: string): Promise<string> {
  await page.getByRole('button', { name: `Copy message for ${name}`, exact: true }).click();
  await expect(
    page.getByText(`Copied ${name}'s message, paste it into a chat`, { exact: true }),
  ).toBeVisible();
  return readClipboard(page);
}

/** The link's path and ticket, e.g. "/r#abc". Fails unless the message holds exactly one link. */
export function linkPath(message: string): string {
  const links = message.match(/https?:\/\/\S+/g) ?? [];
  expect(links).toHaveLength(1);
  const url = new URL(links[0] as string);
  expect(url.search).toBe('');
  return url.pathname + url.hash;
}

/** Screen C to Screen D: checks the greeting, reveals, and reads what is shown. */
export async function reveal(page: Page, greeted: string): Promise<Revealed> {
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Hi, ${greeted}`);
  await page.getByRole('button', { name: 'Reveal my match' }).click();
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading).toContainText("You're the Secret Santa for");
  const recipient = (await heading.innerText()).replace("You're the Secret Santa for", '').trim();
  const hints = page.getByRole('region', { name: 'Gift hints' }).getByRole('paragraph');
  return { recipient, hints: (await hints.count()) ? await hints.innerText() : null };
}

export async function makeTicket(payload: Partial<TicketPayload> = {}): Promise<string> {
  const result = await encodeTicket({
    v: 1,
    from: 'Ann',
    to: 'Ben',
    hints: 'Likes jazz',
    group: 'Office 2026',
    ...payload,
  });
  if (!result.ok) throw new Error(result.error);
  return result.ticket;
}
