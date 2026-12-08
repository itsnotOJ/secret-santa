import type { Page } from '@playwright/test';
import { addPeople, expect, makeTicket, openSetup, shuffle, test } from './fixtures.ts';

// The measurable rules in docs/SPEC.md, "Design direction".

async function expectSizes(page: Page) {
  const problems = await page.evaluate(() => {
    const found: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('button, a, input, textarea')) {
      const label = `${el.tagName} "${el.textContent || el.id}"`;
      const { width, height } = el.getBoundingClientRect();
      if (height < 43.5 || width < 43.5) found.push(`${label} is ${width}x${height}`);
      if (el.matches('input, textarea') && parseFloat(getComputedStyle(el).fontSize) < 16) {
        found.push(`${label} has text under 16px, so iPhones zoom in`);
      }
    }
    return found;
  });
  expect(problems).toEqual([]);
}

test('tap targets are at least 44px and inputs at least 16px on every screen', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Start now' })).toBeVisible();
  await expectSizes(page);
  await openSetup(page);
  await addPeople(page, [{ name: 'Ann', hints: 'Tea' }, { name: 'Ben' }, { name: 'Cy' }]);
  await expectSizes(page);
  await shuffle(page);
  await expectSizes(page);
  await page.goto('/r');
  await expectSizes(page);
  await page.goto(`/r#${await makeTicket()}`);
  await page.reload(); // only the hash changed, so load it as a new visit
  await expect(page.getByRole('button', { name: 'Reveal my match' })).toBeVisible();
  await expectSizes(page);
  await page.getByRole('button', { name: 'Reveal my match' }).click();
  await expect(page.getByRole('button', { name: 'Hide it' })).toBeVisible();
  await expectSizes(page);
});

test('a focused field has the gold ring', async ({ page }) => {
  await openSetup(page);
  await page.getByLabel('Add a name').focus();
  const outline = await page
    .getByLabel('Add a name')
    .evaluate((el) => [getComputedStyle(el).outlineStyle, getComputedStyle(el).outlineColor]);
  expect(outline).toEqual(['solid', 'rgb(233, 185, 73)']);
});

test('the page is one column, 520px at most', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await openSetup(page);
  expect((await page.getByRole('main').boundingBox())?.width).toBe(520);
});

for (const [reducedMotion, animated] of [
  ['no-preference', true],
  ['reduce', false],
] as const) {
  test(`the reveal ${animated ? 'animates' : 'does not animate'} with motion: ${reducedMotion}`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    await page.goto(`/r#${await makeTicket()}`);
    await page.getByRole('button', { name: 'Reveal my match' }).click();
    const name = await page
      .locator('.reveal__card')
      .evaluate((el) => getComputedStyle(el).animationName);
    expect(name !== 'none').toBe(animated);
  });
}

test('the app starts even when Google Fonts never answers', async ({ page }) => {
  const requested = page.waitForRequest(/fonts\.googleapis\.com\/css2/);
  await page.route(/fonts\.googleapis\.com/, () => {}); // left hanging
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Secret Santa');
  await requested;
});
