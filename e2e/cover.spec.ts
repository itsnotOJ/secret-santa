import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

// The button is laid over a picture, so check it lands on the tag at any screen shape.

async function boxes(page: Page) {
  const box = async (selector: string) => {
    const found = await page.locator(selector).boundingBox();
    if (!found) throw new Error(`${selector} is not on screen`);
    return {
      left: found.x,
      top: found.y,
      right: found.x + found.width,
      bottom: found.y + found.height,
    };
  };
  const [title, copy, button, link, image] = [
    await box('h1'),
    await box('.cover p'),
    await box('.cover button'),
    await box('.cover a'),
    await box('.cover img'),
  ];
  return { title, copy, button, link, image };
}

for (const [width, height] of [
  [320, 568],
  [360, 640],
  [390, 664],
  [390, 844],
  [768, 1024],
  [844, 390],
  [1000, 950],
  [1440, 900],
  [1920, 900],
] as const) {
  test(`the cover fits a ${width}x${height} screen, with the button on the tag`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await expect(page.locator('.cover img')).toHaveJSProperty('naturalWidth', 1239);
    const { title, copy, button, link, image } = await boxes(page);

    // The picture reaches every edge.
    expect(image.left).toBeLessThanOrEqual(0.5);
    expect(image.top).toBeLessThanOrEqual(0.5);
    expect(image.right).toBeGreaterThanOrEqual(width - 0.5);
    expect(image.bottom).toBeGreaterThanOrEqual(height - 0.5);

    // The tag's box in the picture, measured in its own pixels (1239 wide).
    const scale = (image.right - image.left) / 1239;
    expect(button.left).toBeGreaterThanOrEqual(image.left + 812 * scale);
    expect(button.right).toBeLessThanOrEqual(image.left + 1098 * scale);
    expect(button.top).toBeGreaterThanOrEqual(image.top + 752 * scale);
    expect(button.bottom).toBeLessThanOrEqual(image.top + 994 * scale);

    // The name, copy and link are together, on one side of the ribbon (603 to 654 in the picture).
    expect(copy.top).toBeGreaterThanOrEqual(title.bottom);
    expect(link.top).toBeGreaterThanOrEqual(copy.bottom);
    const above = link.bottom <= image.top + 603 * scale;
    const below = title.top >= image.top + 654 * scale;
    expect(above || below).toBe(true);
    expect(link.bottom).toBeLessThanOrEqual(height);

    // Everything is on screen without scrolling.
    expect(title.top).toBeGreaterThanOrEqual(0);
    expect(copy.left).toBeGreaterThanOrEqual(0);
    expect(button.right).toBeLessThanOrEqual(width);
    expect(button.bottom).toBeLessThanOrEqual(height);
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(height);
  });
}

test('the cover works with text at twice the size', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('/');
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  const { copy, button, link } = await boxes(page);
  expect(copy.right).toBeLessThanOrEqual(360);
  expect(button.top).toBeGreaterThan(link.bottom);
  for (const item of [button, link]) {
    expect(item.left).toBeGreaterThanOrEqual(0);
    expect(item.right).toBeLessThanOrEqual(360);
  }
  await page.getByRole('button', { name: 'Start now' }).click();
  await expect(page.getByLabel('Add a name')).toBeVisible();
});

test('the link under the copy opens the paste screen', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Received a message? Open it here' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Open your Secret Santa');
});
