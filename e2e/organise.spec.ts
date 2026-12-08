import {
  addPeople,
  copyMessage,
  expect,
  linkPath,
  openSetup,
  reveal,
  shuffle,
  shuffleButton,
  tapAndConfirm,
  test,
  useClipboard,
} from './fixtures.ts';

const GROUP = 'Family Christmas';
const PEOPLE = [
  { name: 'Ann', hints: 'Books, size M jumpers' },
  { name: 'Ben', hints: 'Anything coffee' },
  { name: 'Chioma', hints: 'No candles please\nGarden tools' },
  { name: 'Dev', hints: 'Board games' },
];
const NAMES = PEOPLE.map((p) => p.name);
/** The same people without hints, for tests that aren't about hints. */
const NAMES_ONLY = NAMES.map((name) => ({ name }));

// Also runs on the live site: npm run test:live.
test(
  'a whole draw: everyone gets one person, never themselves, with the right hints',
  { tag: '@live' },
  async ({ page, context, browserName, openFresh, baseURL }) => {
    test.slow(); // five separate browser contexts
    await useClipboard(context, { real: browserName === 'chromium' });
    await openSetup(page);
    await page.getByLabel('Group name').fill(GROUP);
    await addPeople(page, PEOPLE);
    await shuffle(page);
    await expect(page.getByText('0 of 4 sent', { exact: true })).toBeVisible();

    const messages = new Map<string, string>();
    for (const name of NAMES) messages.set(name, await copyMessage(page, name));
    await expect(page.getByText('4 of 4 sent', { exact: true })).toBeVisible();
    await expect(page.getByText('All sent.')).toBeVisible();

    const matches = new Map<string, string>();
    for (const [name, message] of messages) {
      expect(message).toContain(`🎅 Secret Santa · ${GROUP}\nHi ${name}! `);
      expect(message).toContain(`
${new URL(baseURL ?? '').origin}/r#`);
      const phone = await openFresh(linkPath(message));
      await expect(phone.getByText(GROUP)).toBeVisible();
      const { recipient, hints } = await reveal(phone, name);
      expect(recipient).not.toBe(name);
      expect(hints).toBe(PEOPLE.find((p) => p.name === recipient)?.hints);
      matches.set(name, recipient);
    }
    // Each person is someone's recipient exactly once.
    expect([...matches.values()].sort()).toEqual([...NAMES].sort());
  },
);

test('Send uses the share sheet, and closing it leaves the person unsent', async ({ page }) => {
  await page.addInitScript(() => {
    const calls: ShareData[] = [];
    Object.assign(window, { shareCalls: calls });
    Object.defineProperty(navigator, 'share', {
      value: async (data: ShareData) => {
        calls.push(data);
        if (calls.length === 1) throw new DOMException('closed', 'AbortError');
      },
    });
  });
  await openSetup(page);
  await addPeople(page, NAMES_ONLY);
  await shuffle(page);
  const shareCalls = () =>
    page.evaluate(() => (window as unknown as { shareCalls: ShareData[] }).shareCalls);

  await page.getByRole('button', { name: 'Send to Ann' }).click();
  await expect.poll(async () => (await shareCalls()).length).toBe(1);
  await expect(page.getByText('0 of 4 sent', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Send to Ann' }).click();
  await expect(page.getByText('Sent to Ann', { exact: true })).toBeVisible();
  await expect(page.getByText('1 of 4 sent', { exact: true })).toBeVisible();
  const [, sent] = await shareCalls();
  // Only text: a separate url makes some apps show the link twice.
  expect(Object.keys(sent ?? {})).toEqual(['text']);
  expect(linkPath(sent?.text ?? '')).toMatch(/^\/r#[\w-]+$/);
});

test.describe('saved on the phone', () => {
  test('a reload during setup keeps the group, names and hints', async ({ page }) => {
    await openSetup(page);
    await page.getByLabel('Group name').fill(GROUP);
    await addPeople(page, PEOPLE.slice(0, 2));
    await page.reload();

    await expect(page.getByLabel('Group name')).toHaveValue(GROUP);
    await expect(page.getByRole('button', { name: /^Remove / })).toHaveCount(2);
    await expect(page.getByLabel('Gift hints for Ann')).toHaveValue('Books, size M jumpers');
    await expect(page.getByLabel('Gift hints for Ben')).toHaveValue('Anything coffee');
  });

  test('a reload on the send list keeps the draw and who was sent', async ({ page, context }) => {
    await useClipboard(context);
    await openSetup(page);
    await page.getByLabel('Group name').fill(GROUP);
    await addPeople(page, NAMES_ONLY);
    await shuffle(page);
    const before = await copyMessage(page, 'Ben');
    await page.reload();

    await expect(page.getByRole('heading', { level: 1 })).toHaveText(GROUP);
    await expect(page.getByText('1 of 4 sent', { exact: true })).toBeVisible();
    await expect(page.getByRole('listitem').filter({ hasText: 'Ben' })).toContainText('✓ Sent');
    await expect(page.getByText('Not sent yet')).toHaveCount(3);
    expect(await copyMessage(page, 'Ben')).toBe(before);
  });
});

test.describe('starting again', () => {
  test('Edit & reshuffle asks first, makes a new draw, and old links still open', async ({
    page,
    context,
    openFresh,
  }) => {
    await useClipboard(context);
    await openSetup(page);
    await addPeople(page, PEOPLE);
    await shuffle(page);
    const oldMessage = await copyMessage(page, 'Ann');
    const old = await reveal(await openFresh(linkPath(oldMessage)), 'Ann');

    await tapAndConfirm(page, 'Edit & reshuffle', /Links you've already sent will still open/);

    // Everything is back as typed.
    await expect(page.getByLabel('Gift hints for Ann')).toHaveValue('Books, size M jumpers');
    await addPeople(page, [{ name: 'Eve' }]);
    await shuffle(page);

    await expect(page.getByText('0 of 5 sent', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Send to Eve' })).toBeVisible();
    expect(linkPath(await copyMessage(page, 'Ann'))).not.toBe(linkPath(oldMessage));

    expect(await reveal(await openFresh(linkPath(oldMessage)), 'Ann')).toEqual(old);
  });

  test('the confirmation goes away by itself', async ({ page }) => {
    await openSetup(page);
    await addPeople(page, NAMES_ONLY);
    await shuffle(page);
    await page.getByRole('button', { name: 'Edit & reshuffle' }).click();
    await page.getByRole('heading', { level: 1 }).click(); // off the footer, which holds the timer
    await expect(page.getByRole('button', { name: 'Edit & reshuffle' })).toBeVisible({
      timeout: 8000,
    });
    await expect(page.getByText('0 of 4 sent', { exact: true })).toBeVisible();
  });

  test('a double-tap on New draw does not erase the draw', async ({ page }) => {
    await openSetup(page);
    await addPeople(page, NAMES_ONLY);
    await shuffle(page);
    await page.getByRole('button', { name: 'New draw' }).dblclick();
    await expect(page.getByRole('button', { name: 'Tap again to confirm' })).toBeVisible();
    await page.reload();
    await expect(page.getByText('0 of 4 sent', { exact: true })).toBeVisible();
  });

  test('New draw asks first, then forgets everything', async ({ page }) => {
    await openSetup(page);
    await page.getByLabel('Group name').fill(GROUP);
    await addPeople(page, NAMES_ONLY);
    await shuffle(page);
    await tapAndConfirm(page, 'New draw', /This clears every name from this phone/);

    await expect(page.getByRole('button', { name: /^Remove / })).toHaveCount(0);
    await openSetup(page); // the cover is back, as for a new organiser
    await expect(page.getByLabel('Group name')).toHaveValue('');
    await expect(page.getByText('Add 3 more people to shuffle')).toBeVisible();
  });
});

test.describe('validation', () => {
  test('a duplicate name is refused, whatever its case or spacing', async ({ page }) => {
    await openSetup(page);
    await addPeople(page, [{ name: 'Ann Lee' }]);
    await addPeople(page, [{ name: '  ann   LEE ' }]);
    await expect(page.getByText('Ann Lee is already on the list.')).toBeVisible();
    await expect(page.getByLabel('Add a name')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByRole('button', { name: /^Remove / })).toHaveCount(1);
  });

  test('Shuffle does nothing with fewer than 3 people', async ({ page }) => {
    await openSetup(page);
    for (const [name, text] of [
      ['Ann', 'Add 2 more people to shuffle'],
      ['Ben', 'Add 1 more person to shuffle'],
    ] as const) {
      await addPeople(page, [{ name }]);
      await expect(page.getByText(text)).toBeVisible();
      await expect(shuffleButton(page)).toHaveAttribute('aria-disabled', 'true');
      await shuffleButton(page).click({ force: true });
      await expect(page.getByText(text)).toBeVisible();
    }
    await addPeople(page, [{ name: 'Cat' }]);
    await expect(page.getByText('3 people · ready')).toBeVisible();
    await shuffle(page);
    await expect(page.getByText('0 of 3 sent', { exact: true })).toBeVisible();
  });

  test('a 51st person cannot be added, and 50 can be drawn', async ({ page }) => {
    test.slow(); // 50 people take about 50 seconds in WebKit on CI
    await openSetup(page);
    await addPeople(
      page,
      Array.from({ length: 50 }, (_, i) => ({ name: `Person ${i + 1}` })),
    );
    await expect(page.getByText('50 people is the maximum.')).toBeVisible();
    await expect(page.getByLabel('Add a name')).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Add', exact: true })).toBeDisabled();
    await shuffle(page);
    await expect(page.getByText('0 of 50 sent', { exact: true })).toBeVisible();
  });
});
