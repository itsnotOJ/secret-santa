import { buildMessage, buildRevealLink } from '../src/lib/message.ts';
import { expect, makeTicket, reveal, test } from './fixtures.ts';

test('paste fallback: a whole message opens, and reloading keeps it', async ({ page, baseURL }) => {
  const ticket = await makeTicket();
  const message = buildMessage({
    group: 'Office 2026',
    name: 'Ann',
    link: buildRevealLink(baseURL ?? '', ticket),
  });
  await page.goto('/r');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Open your Secret Santa');
  await expect(page.getByText("Your link didn't open properly.")).toHaveCount(0);

  await page.getByLabel('Your message').fill(message);
  await page.getByRole('button', { name: 'Open my ticket' }).click();
  expect(await reveal(page, 'Ann')).toEqual({ recipient: 'Ben', hints: 'Likes jazz' });

  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hi, Ann');
});

// consoleOutput (fixtures.ts) also fails these if anything is printed or thrown.
test.describe('a broken ticket shows a friendly error', () => {
  for (const [name, hash] of [
    ['garbage', async () => 'garbage'],
    ['a truncated ticket', async () => (await makeTicket()).slice(0, -12)],
    ['a ticket cut to a few characters', async () => (await makeTicket()).slice(0, 20)],
    ['bad percent-encoding', async () => '%E0%A4%A'],
  ] as const) {
    test(name, async ({ page }) => {
      await page.goto(`/r#${await hash()}`);
      await expect(page.getByText("Your link didn't open properly.")).toBeVisible();

      // The way out works: pasting the same thing explains, pasting a good one opens.
      await page.getByLabel('Your message').fill(await hash());
      await page.getByRole('button', { name: 'Open my ticket' }).click();
      await expect(page.getByRole('alert')).toContainText("doesn't look like a full ticket");
      await page.getByLabel('Your message').fill(await makeTicket());
      await page.getByRole('button', { name: 'Open my ticket' }).click();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hi, Ann');
    });
  }
});
