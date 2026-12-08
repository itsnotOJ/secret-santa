import type { Page } from '@playwright/test';
import { addPeople, expect, makeTicket, openSetup, reveal, shuffle, test } from './fixtures.ts';

const WIDTH = 360;
const NAMES = [
  'Oluwaseun Adebayo-Okonkwo',
  'Zoë',
  '李华',
  'Sam 🎄🎁',
  '👩‍👩‍👧‍👦 The Riveras',
  'W'.repeat(40), // the longest name allowed, with nowhere to break
];

test.use({ viewport: { width: WIDTH, height: 740 }, realFonts: true });

/** Nothing may reach past the sides of the screen, or be cut off inside its own box. */
async function expectFits(page: Page) {
  const problems = await page.evaluate((width) => {
    const found: string[] = [];
    if (document.documentElement.scrollWidth > width) found.push('the page scrolls sideways');
    for (const el of document.querySelectorAll<HTMLElement>('main *:not(.visually-hidden)')) {
      const box = el.getBoundingClientRect();
      const label = `${el.tagName} "${(el.textContent ?? '').slice(0, 30)}"`;
      if (box.right > width + 0.5 || box.left < -0.5) found.push(`${label} is off screen`);
      if (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1 && !el.matches('input')) {
        found.push(`${label} overflows its box`);
      }
    }
    return found;
  }, WIDTH);
  expect(problems).toEqual([]);
}

test('long, accented, Chinese and emoji names fit the organiser screens', async ({ page }) => {
  await openSetup(page);
  await addPeople(
    page,
    NAMES.map((name) => ({ name })),
  );
  for (const name of NAMES) await expect(page.getByText(name, { exact: true })).toBeVisible();
  await expectFits(page);

  await shuffle(page);
  for (const name of NAMES) await expect(page.getByText(name, { exact: true })).toBeVisible();
  await expectFits(page);
});

for (const name of NAMES) {
  test(`"${name}" fits the greeting and the reveal`, async ({ page }) => {
    const group = 'G'.repeat(60);
    const hints = `https://example.com/${'x'.repeat(170)}`;
    await page.goto(`/r#${await makeTicket({ from: name, to: name, hints, group })}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Hi, ${name}`);
    await expectFits(page);
    expect(await reveal(page, name)).toEqual({ recipient: name, hints });
    await expectFits(page);
  });
}

test('every screen fits with text at twice the size', async ({ page }) => {
  const enlarge = () =>
    page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
  await openSetup(page);
  await enlarge();
  await addPeople(
    page,
    NAMES.slice(0, 3).map((name) => ({ name, hints: 'Books' })),
  );
  await expectFits(page);
  await shuffle(page);
  await expectFits(page);

  await page.goto(`/r#${await makeTicket({ from: 'Ann', to: 'Oluwaseun Adebayo-Okonkwo' })}`);
  await enlarge();
  await expect(page.getByRole('button', { name: 'Reveal my match' })).toBeVisible();
  await expectFits(page);
  await reveal(page, 'Ann');
  await expectFits(page);
  await page.goto('/r');
  await enlarge();
  await expectFits(page);
});
