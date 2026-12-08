// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDraw } from '../lib/organise.ts';
import type { ShareCapable } from '../lib/share.ts';
import { createStorage, type AppStorage, type KeyValueStore } from '../lib/storage.ts';
import Organise from './Organise.tsx';
import SendScreen from './organiser/SendScreen.tsx';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function memoryStore(): KeyValueStore {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
}

function makeNav() {
  return {
    share: vi.fn<(data: ShareData) => Promise<void>>().mockResolvedValue(undefined),
    clipboard: { writeText: vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined) },
  };
}

function renderOrganise(
  options: {
    storage?: AppStorage;
    nav?: ShareCapable;
    cryptoSupported?: boolean;
    stayOnCover?: boolean;
  } = {},
) {
  const storage = options.storage ?? createStorage(memoryStore());
  const nav = options.nav ?? makeNav();
  const user = userEvent.setup();
  const view = render(
    <Organise storage={storage} nav={nav} cryptoSupported={options.cryptoSupported ?? true} />,
  );
  // Past the cover, which only shows when nothing has been started.
  const start = screen.queryByRole('button', { name: 'Start now' });
  if (start && !options.stayOnCover) fireEvent.click(start);
  return { user, storage, nav, ...view };
}

async function addNames(user: ReturnType<typeof userEvent.setup>, ...names: string[]) {
  for (const name of names) {
    await user.type(screen.getByLabelText('Add a name'), `${name}{Enter}`);
  }
}

/** The second, deliberate tap: later than a double-tap would land. */
async function confirmTap(user: ReturnType<typeof userEvent.setup>) {
  await new Promise((resolve) => setTimeout(resolve, 450));
  await user.click(screen.getByRole('button', { name: 'Tap again to confirm' }));
}

const shuffleButton = () => screen.getByRole('button', { name: /shuffle & match/i });
const peopleList = () => screen.getByRole('list', { name: 'People taking part' });

async function savedDrawStorage(groupName = '') {
  const storage = createStorage(memoryStore());
  const people = ['Ann', 'Ben', 'Cy'].map((name) => ({ name, hints: '' }));
  const result = await createDraw(groupName, people);
  if (!result.ok) throw new Error('crypto unavailable in test environment');
  storage.saveDraw(result.draw);
  storage.saveDraft({ groupName, participants: people });
  return storage;
}

describe('Cover', () => {
  const startButton = () => screen.queryByRole('button', { name: 'Start now' });

  it('says what the app does, and Start now opens Setup ready to type', async () => {
    const { user } = renderOrganise({ stayOnCover: true });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Secret Santa');
    expect(screen.getByText(/send each person a private link/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Start now' }));
    expect(screen.getByLabelText('Add a name')).toHaveFocus();
    expect(startButton()).not.toBeInTheDocument();
  });

  it('links to the paste screen for people whose message link did not open', async () => {
    const { user } = renderOrganise({ stayOnCover: true });
    const link = () => screen.queryByRole('link', { name: 'Received a message? Open it here' });
    expect(link()).toHaveAttribute('href', '/r');
    await user.click(screen.getByRole('button', { name: 'Start now' }));
    expect(link()).not.toBeInTheDocument();
  });

  it('comes back if nothing was typed', () => {
    const { storage, unmount } = renderOrganise();
    unmount();
    renderOrganise({ storage, stayOnCover: true });
    expect(startButton()).toBeInTheDocument();
  });

  it.each([
    { groupName: 'Office', participants: [] },
    { groupName: '', participants: [{ name: 'Ann', hints: '' }] },
  ])('is skipped once a draft is started: %j', (draft) => {
    const storage = createStorage(memoryStore());
    storage.saveDraft(draft);
    renderOrganise({ storage, stayOnCover: true });
    expect(startButton()).not.toBeInTheDocument();
    expect(screen.getByLabelText('Add a name')).toBeInTheDocument();
  });

  it('is skipped when a draw is saved', async () => {
    renderOrganise({ storage: await savedDrawStorage(), stayOnCover: true });
    expect(startButton()).not.toBeInTheDocument();
    expect(screen.getByText('0 of 3 sent')).toBeInTheDocument();
  });
});

describe('Setup screen', () => {
  it('shows the empty state before anyone is added', () => {
    renderOrganise();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Secret Santa');
    expect(screen.getByText(/add everyone taking part, including yourself/i)).toBeInTheDocument();
  });

  it('adds names with Enter, keeps focus in the input, and removes them with undo', async () => {
    const { user } = renderOrganise();
    await addNames(user, 'Ann', 'Ben', 'Cy');

    const input = screen.getByLabelText('Add a name');
    expect(input).toHaveValue('');
    expect(input).toHaveFocus();
    expect(within(peopleList()).getAllByRole('listitem')).toHaveLength(3);

    await user.click(screen.getByRole('button', { name: 'Remove Ben' }));
    expect(screen.queryByText('Ben', { selector: '.gift-tag__name' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove Cy' })).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent('Removed Ben');

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    const names = within(peopleList())
      .getAllByRole('listitem')
      .map((li) => li.querySelector('.gift-tag__name')?.textContent);
    expect(names).toEqual(['Ann', 'Ben', 'Cy']);
  });

  it('ignores a blank Add', async () => {
    const { user } = renderOrganise();
    await user.type(screen.getByLabelText('Add a name'), '   {Enter}');
    expect(screen.queryByRole('list', { name: 'People taking part' })).not.toBeInTheDocument();
  });

  it('blocks a duplicate name (ignoring case) and clears the error on typing', async () => {
    const { user } = renderOrganise();
    await addNames(user, 'Ann', ' ann ');

    const input = screen.getByLabelText('Add a name');
    expect(within(peopleList()).getAllByRole('listitem')).toHaveLength(1);
    expect(
      screen.getByText('Ann is already on the list. Add an initial to tell them apart.'),
    ).toBeInTheDocument();
    expect(input).toHaveAttribute('aria-invalid', 'true');

    await user.type(input, 'e');
    expect(screen.queryByText(/already on the list/i)).not.toBeInTheDocument();
    expect(input).not.toHaveAttribute('aria-invalid');
  });

  it('keeps Shuffle disabled under 3 people', async () => {
    const { user } = renderOrganise();
    await addNames(user, 'Ann', 'Ben');
    expect(shuffleButton()).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('Add 1 more person to shuffle')).toBeInTheDocument();

    await user.click(shuffleButton());
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Secret Santa');

    await addNames(user, 'Cy');
    expect(shuffleButton()).not.toHaveAttribute('aria-disabled');
    expect(screen.getByText('3 people · ready')).toBeInTheDocument();
  });

  it('keeps Shuffle off and says why when the browser has no Web Crypto', async () => {
    const { user } = renderOrganise({ cryptoSupported: false });
    await addNames(user, 'Ann', 'Ben', 'Cy');
    expect(screen.getByText(/can't make secret links/i)).toBeInTheDocument();
    expect(shuffleButton()).toHaveAttribute('aria-disabled', 'true');
  });

  it('opens gift hints on demand and autosaves the draft', async () => {
    const { user, storage } = renderOrganise();
    await addNames(user, 'Ann');
    await user.type(screen.getByLabelText('Group name (optional)'), 'Office');
    await user.click(screen.getByRole('button', { name: 'Add gift hints for Ann' }));
    const hints = screen.getByLabelText('Gift hints for Ann');
    expect(hints).toHaveFocus();
    await user.type(hints, 'books');

    expect(storage.loadDraft()).toEqual({
      groupName: 'Office',
      participants: [{ name: 'Ann', hints: 'books' }],
    });
  });

  it('shows a notice when the browser is not saving', () => {
    renderOrganise({ storage: createStorage(memoryStore(), false) });
    expect(screen.getByText(/this browser isn't saving anything/i)).toBeInTheDocument();
  });
});

describe('Shuffle', () => {
  it('shows the Send screen, focuses its heading and saves the draw', async () => {
    const { user, storage } = renderOrganise();
    await addNames(user, 'Ann', 'Ben', 'Cy');
    await user.click(shuffleButton());

    const heading = await screen.findByRole('heading', { level: 1, name: 'Matched!' });
    expect(heading).toHaveFocus();
    expect(screen.getByText('0 of 3 sent')).toBeInTheDocument();
    for (const name of ['Ann', 'Ben', 'Cy']) {
      expect(screen.getByRole('button', { name: `Send to ${name}` })).toBeInTheDocument();
    }
    const draw = storage.loadDraw();
    expect(draw?.entries.map((e) => e.name)).toEqual(['Ann', 'Ben', 'Cy']);
    expect(document.title).toBe('Send messages · Secret Santa');
  });

  it('reopens straight on the Send screen when a draw is saved', async () => {
    const storage = await savedDrawStorage('Office');
    renderOrganise({ storage });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Office');
    expect(screen.getByRole('heading', { level: 1 })).not.toHaveFocus();
  });
});

describe('Send screen', () => {
  it('shares the message and marks the person sent, surviving a reload', async () => {
    const storage = await savedDrawStorage();
    const nav = makeNav();
    const { user, unmount } = renderOrganise({ storage, nav });

    await user.click(screen.getByRole('button', { name: 'Send to Ann' }));
    const text = nav.share.mock.calls[0]?.[0].text ?? '';
    expect(text).toContain('Hi Ann!');
    expect(text).toMatch(/\/r#[A-Za-z0-9_-]+/);
    expect(screen.getByText('1 of 3 sent')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send again to Ann' })).toBeInTheDocument();

    unmount();
    renderOrganise({ storage, nav });
    expect(screen.getByText('1 of 3 sent')).toBeInTheDocument();
    expect(screen.getByText('✓ Sent')).toBeInTheDocument();
  });

  it('does nothing when the share sheet is cancelled', async () => {
    const storage = await savedDrawStorage();
    const abort = Object.assign(new Error('cancelled'), { name: 'AbortError' });
    const nav = { ...makeNav(), share: vi.fn().mockRejectedValue(abort) };
    const { user } = renderOrganise({ storage, nav });

    await user.click(screen.getByRole('button', { name: 'Send to Ann' }));
    expect(screen.getByText('0 of 3 sent')).toBeInTheDocument();
    expect(nav.clipboard.writeText).not.toHaveBeenCalled();
  });

  it('copies with the Copy button and marks sent', async () => {
    const storage = await savedDrawStorage();
    const nav = makeNav();
    const { user } = renderOrganise({ storage, nav });

    await user.click(screen.getByRole('button', { name: 'Copy message for Ben' }));
    expect(nav.clipboard.writeText).toHaveBeenCalledWith(expect.stringContaining('Hi Ben!'));
    expect(
      screen.getByText(/copied ben's message, paste it into a chat/i, {
        selector: '.send-row__status',
      }),
    ).toBeInTheDocument();
    expect(storage.loadDraw()?.entries.find((e) => e.name === 'Ben')?.sent).toBe(true);
  });

  it('shows the text to copy by hand when share and copy both fail', async () => {
    const storage = await savedDrawStorage();
    const nav: ShareCapable = {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
    };
    const { user } = renderOrganise({ storage, nav });

    await user.click(screen.getByRole('button', { name: 'Send to Cy' }));
    const box = screen.getByLabelText(/copy didn't work\. select this text and send it to cy/i);
    expect((box as HTMLTextAreaElement).value).toContain('Hi Cy!');
    expect(box).toHaveFocus();

    await user.click(screen.getByRole('button', { name: 'Mark as sent' }));
    expect(screen.getByText('1 of 3 sent')).toBeInTheDocument();
    expect(screen.queryByLabelText(/copy didn't work/i)).not.toBeInTheDocument();
  });
});

describe('Edit & reshuffle / New draw', () => {
  it('needs a second tap, warns about old links, and goes back to Setup with the names', async () => {
    const storage = await savedDrawStorage();
    const { user } = renderOrganise({ storage });

    await user.click(screen.getByRole('button', { name: 'Edit & reshuffle' }));
    expect(screen.getByRole('button', { name: 'Tap again to confirm' })).toBeInTheDocument();
    expect(screen.getByText(/will still open and show the old match/i)).toBeInTheDocument();
    expect(storage.loadDraw()).not.toBeNull();

    await confirmTap(user);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Secret Santa');
    expect(within(peopleList()).getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByLabelText('Add a name')).toHaveFocus();
    expect(storage.loadDraw()).toBeNull();
  });

  it('resets the confirm after 4 seconds', async () => {
    const storage = await savedDrawStorage();
    renderOrganise({ storage });
    vi.useFakeTimers();

    fireEvent.click(screen.getByRole('button', { name: 'Edit & reshuffle' }));
    expect(screen.getByRole('button', { name: 'Tap again to confirm' })).toBeInTheDocument();

    act(() => vi.advanceTimersByTime(3900));
    expect(screen.getByRole('button', { name: 'Tap again to confirm' })).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(200));
    expect(screen.getByRole('button', { name: 'Edit & reshuffle' })).toBeInTheDocument();
    expect(screen.queryByText(/old match/i)).not.toBeInTheDocument();
  });

  it('holds the confirm while a mouse is over the footer, then resets after it leaves', async () => {
    const storage = await savedDrawStorage();
    renderOrganise({ storage });
    vi.useFakeTimers();
    const footer = screen.getByRole('contentinfo');

    // The pointer is over the button before it is clicked, as it is in real use.
    fireEvent.pointerEnter(footer, { pointerType: 'mouse' });
    fireEvent.click(screen.getByRole('button', { name: 'Edit & reshuffle' }));
    act(() => vi.advanceTimersByTime(10_000));
    expect(screen.getByRole('button', { name: 'Tap again to confirm' })).toBeInTheDocument();

    fireEvent.pointerLeave(footer, { pointerType: 'mouse' });
    act(() => vi.advanceTimersByTime(4100));
    expect(screen.getByRole('button', { name: 'Edit & reshuffle' })).toBeInTheDocument();
  });

  it('does not pause for touch', async () => {
    const storage = await savedDrawStorage();
    renderOrganise({ storage });
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole('button', { name: 'New draw' }));
    fireEvent.pointerEnter(screen.getByRole('contentinfo'), { pointerType: 'touch' });
    act(() => vi.advanceTimersByTime(4100));
    expect(screen.getByRole('button', { name: 'New draw' })).toBeInTheDocument();
  });

  it('New draw clears everything after a second tap', async () => {
    const storage = await savedDrawStorage('Office');
    const { user } = renderOrganise({ storage });

    await user.click(screen.getByRole('button', { name: 'New draw' }));
    expect(screen.getByText(/clears every name/i)).toBeInTheDocument();
    await confirmTap(user);

    expect(screen.getByText(/add everyone taking part/i)).toBeInTheDocument();
    expect(storage.loadDraw()).toBeNull();
    expect(screen.getByLabelText('Group name (optional)')).toHaveValue('');
  });
});

describe('review regressions', () => {
  it('survives a participant named __proto__ on the Send screen', async () => {
    const { user } = renderOrganise();
    await addNames(user, '__proto__', 'constructor', 'Ann');
    await user.click(shuffleButton());
    expect(await screen.findByRole('heading', { level: 1, name: 'Matched!' })).toBeInTheDocument();
    expect(screen.getAllByText('Not sent yet')).toHaveLength(3);
  });

  it('warns instead of claiming another tab when the draw could not be saved', async () => {
    const store = memoryStore();
    const failingDrawWrites: KeyValueStore = {
      ...store,
      setItem: (k, v) => {
        if (k.endsWith(':draw')) throw new Error('quota');
        store.setItem(k, v);
      },
    };
    const storage = createStorage(failingDrawWrites);
    const { user } = renderOrganise({ storage });
    await addNames(user, 'Ann', 'Ben', 'Cy');
    await user.click(shuffleButton());
    await screen.findByRole('heading', { level: 1, name: 'Matched!' });
    expect(screen.getByText(/couldn't save/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Send to Ann' }));
    expect(screen.getByText('1 of 3 sent')).toBeInTheDocument();
    expect(screen.queryByText(/replaced in another tab/i)).not.toBeInTheDocument();
  });

  it('does not delete a newer draw from an old tab', async () => {
    const storage = await savedDrawStorage();
    const { user } = renderOrganise({ storage });
    // Another tab reshuffles.
    const newer = await createDraw(
      '',
      ['Dee', 'Eve', 'Fay'].map((name) => ({ name, hints: '' })),
    );
    if (!newer.ok) throw new Error('crypto unavailable');
    storage.saveDraw(newer.draw);

    await user.click(screen.getByRole('button', { name: 'New draw' }));
    await confirmTap(user);

    expect(storage.loadDraw()?.id).toBe(newer.draw.id);
    expect(screen.getByRole('button', { name: 'Send to Dee' })).toBeInTheDocument();
  });

  it('refuses to share an outdated link once another tab replaced the draw', async () => {
    const storage = await savedDrawStorage();
    const nav = makeNav();
    const { user } = renderOrganise({ storage, nav });
    const newer = await createDraw(
      '',
      ['Dee', 'Eve', 'Fay'].map((name) => ({ name, hints: '' })),
    );
    if (!newer.ok) throw new Error('crypto unavailable');
    storage.saveDraw(newer.draw);

    await user.click(screen.getByRole('button', { name: 'Send to Ann' }));
    expect(nav.share).not.toHaveBeenCalled();
    expect(screen.getByText(/replaced in another tab/i)).toBeInTheDocument();
    expect(screen.getByText('0 of 3 sent')).toBeInTheDocument();
  });

  it('turns off Send and Copy once the draw was replaced in another tab', async () => {
    const storage = await savedDrawStorage();
    const { user } = renderOrganise({ storage });
    const newer = await createDraw(
      '',
      ['Dee', 'Eve', 'Fay'].map((name) => ({ name, hints: '' })),
    );
    if (!newer.ok) throw new Error('crypto unavailable');
    storage.saveDraw(newer.draw);
    await user.click(screen.getByRole('button', { name: 'Send to Ann' }));
    expect(screen.getByText(/replaced in another tab/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send to Ben' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Copy message for Ben' })).toBeDisabled();
  });

  it('keeps sending when the saved draw vanished (site data cleared), with a warning', async () => {
    const storage = await savedDrawStorage();
    const nav = makeNav();
    const { user } = renderOrganise({ storage, nav });
    storage.clearDraw();
    await user.click(screen.getByRole('button', { name: 'Send to Ann' }));
    expect(nav.share).toHaveBeenCalledTimes(1);
    expect(screen.getByText('1 of 3 sent')).toBeInTheDocument();
    expect(screen.getByText(/couldn't save/i)).toBeInTheDocument();
    expect(screen.queryByText(/replaced in another tab/i)).not.toBeInTheDocument();
  });

  it('hides an open copy-by-hand box once the draw was replaced', async () => {
    const storage = await savedDrawStorage();
    const nav: ShareCapable = {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
    };
    const { user } = renderOrganise({ storage, nav });
    await user.click(screen.getByRole('button', { name: 'Send to Ann' }));
    expect(screen.getByLabelText(/copy didn't work/i)).toBeInTheDocument();

    const newer = await createDraw(
      '',
      ['Dee', 'Eve', 'Fay'].map((name) => ({ name, hints: '' })),
    );
    if (!newer.ok) throw new Error('crypto unavailable');
    storage.saveDraw(newer.draw);
    await user.click(screen.getByRole('button', { name: 'Send to Ben' }));
    expect(screen.getByText(/replaced in another tab/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/copy didn't work/i)).not.toBeInTheDocument();
  });

  it('hides an open copy-by-hand box as soon as another tab replaces the draw', async () => {
    const storage = await savedDrawStorage();
    const nav: ShareCapable = {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
    };
    const { user } = renderOrganise({ storage, nav });
    await user.click(screen.getByRole('button', { name: 'Send to Ann' }));
    expect(screen.getByLabelText(/copy didn't work/i)).toBeInTheDocument();

    const newer = await createDraw(
      '',
      ['Dee', 'Eve', 'Fay'].map((name) => ({ name, hints: '' })),
    );
    if (!newer.ok) throw new Error('crypto unavailable');
    storage.saveDraw(newer.draw);
    fireEvent(window, new StorageEvent('storage'));
    expect(screen.getByText(/replaced in another tab/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/copy didn't work/i)).not.toBeInTheDocument();
  });

  it('cannot undo past the 50-person cap', async () => {
    const storage = createStorage(memoryStore());
    storage.saveDraft({
      groupName: '',
      participants: Array.from({ length: 50 }, (_, i) => ({ name: `P${i + 1}`, hints: '' })),
    });
    const { user } = renderOrganise({ storage });
    await user.click(screen.getByRole('button', { name: 'Remove P1' }));
    await addNames(user, 'New');
    expect(screen.getByText('50 people is the maximum.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
  });

  it('flags a group name over 60 characters and a name over 40', async () => {
    const { user } = renderOrganise();
    await addNames(user, 'Ann', 'Ben', 'Cy', 'x'.repeat(41));
    expect(screen.getByText('Names can be up to 40 characters.')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Group name (optional)'), 'g'.repeat(61));
    expect(screen.getByText('Group names can be up to 60 characters.')).toBeInTheDocument();
    expect(shuffleButton()).toHaveAttribute('aria-disabled', 'true');
  });

  it('starts a fresh undo countdown after Undo was clicked with the mouse over it', async () => {
    const { user } = renderOrganise();
    await addNames(user, 'Ann', 'Ben', 'Cy');
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole('button', { name: 'Remove Ann' }));
    const undo = screen.getByRole('button', { name: 'Undo' });
    fireEvent.pointerEnter(undo.parentElement as HTMLElement, { pointerType: 'mouse' });
    fireEvent.click(undo); // toast unmounts under the pointer: no pointerleave
    fireEvent.click(screen.getByRole('button', { name: 'Remove Ben' }));
    act(() => vi.advanceTimersByTime(5100));
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
  });
});

describe('QA regressions (2026-12-07)', () => {
  it.each(['Edit & reshuffle', 'New draw'])(
    'a double-tap on %s does not confirm it',
    async (name) => {
      const { user, storage } = renderOrganise({ storage: await savedDrawStorage() });
      await user.dblClick(screen.getByRole('button', { name }));
      expect(screen.getByRole('button', { name: 'Tap again to confirm' })).toBeInTheDocument();
      expect(storage.loadDraw()).not.toBeNull();
      expect(storage.loadDraft()?.participants).toHaveLength(3);
    },
  );

  it('a held Enter key does not press either footer button again', async () => {
    renderOrganise({ storage: await savedDrawStorage() });
    for (const name of ['Edit & reshuffle', 'New draw']) {
      const button = screen.getByRole('button', { name });
      // fireEvent returns false when the default action (the click) was prevented.
      expect(fireEvent.keyDown(button, { key: 'Enter', repeat: true })).toBe(false);
      expect(fireEvent.keyDown(button, { key: 'Enter' })).toBe(true);
    }
  });

  it('will not shuffle while a typed name has not been added', async () => {
    const { user, storage } = renderOrganise();
    await addNames(user, 'Ann', 'Ben', 'Cy');
    const input = screen.getByLabelText('Add a name');
    await user.type(input, 'Dee');
    await user.click(shuffleButton());
    expect(screen.getByText(/This name isn't on the list yet/)).toBeInTheDocument();
    expect(input).toHaveFocus();
    expect(storage.loadDraw()).toBeNull();

    await user.keyboard('{Enter}');
    await user.click(shuffleButton());
    expect(await screen.findByText('0 of 4 sent')).toBeInTheDocument();
  });

  it('shuffles when the add box holds only spaces', async () => {
    const { user } = renderOrganise();
    await addNames(user, 'Ann', 'Ben', 'Cy');
    await user.type(screen.getByLabelText('Add a name'), '   ');
    await user.click(shuffleButton());
    expect(await screen.findByText('0 of 3 sent')).toBeInTheDocument();
  });
});

describe('release review', () => {
  async function newerDraw() {
    const people = ['Dee', 'Eve', 'Fay'].map((name) => ({ name, hints: '' }));
    const result = await createDraw('', people);
    if (!result.ok) throw new Error('crypto unavailable');
    return result.draw;
  }

  it('refuses old links when the draw vanished first and was replaced later', async () => {
    const storage = await savedDrawStorage();
    const nav = makeNav();
    const { user } = renderOrganise({ storage, nav });
    storage.clearDraw(); // another tab taps Edit & reshuffle
    await user.click(screen.getByRole('button', { name: 'Send to Ann' }));
    expect(nav.share).toHaveBeenCalledTimes(1);

    storage.saveDraw(await newerDraw()); // and then shuffles
    await user.click(screen.getByRole('button', { name: 'Send to Ben' }));
    expect(nav.share).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/replaced in another tab/i)).toBeInTheDocument();
  });

  it('Edit keeps the names when everything saved on the phone is gone', async () => {
    const storage = await savedDrawStorage('Office');
    const { user } = renderOrganise({ storage });
    storage.clearAll();
    await user.click(screen.getByRole('button', { name: 'Edit & reshuffle' }));
    await confirmTap(user);
    expect(within(peopleList()).getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByLabelText('Group name (optional)')).toHaveValue('Office');
  });

  it('survives a browser translating the confirmation', async () => {
    renderOrganise({ storage: await savedDrawStorage() });
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole('button', { name: 'New draw' }));
    // Chrome's translation swaps each text node for a <font> element.
    const warning = screen.getByText(/clears every name/i);
    for (const node of [...warning.childNodes]) {
      const font = document.createElement('font');
      font.textContent = 'traducido';
      warning.replaceChild(font, node);
    }
    act(() => vi.advanceTimersByTime(4100));
    expect(screen.getByRole('button', { name: 'New draw' })).toBeInTheDocument();
    expect(warning).toBeEmptyDOMElement();
  });

  it.each(['Edit & reshuffle', 'New draw'])('%s warns about old links', async (name) => {
    const { user } = renderOrganise({ storage: await savedDrawStorage() });
    await user.click(screen.getByRole('button', { name }));
    expect(
      screen.getByText(
        /will still open and show the old match\. Tell everyone which message is the new one\./,
      ),
    ).toBeInTheDocument();
  });

  it('links to the public site, not the page it was opened on', async () => {
    const storage = await savedDrawStorage();
    const draw = storage.loadDraw();
    if (!draw) throw new Error('no draw');
    const nav = makeNav();
    render(
      <SendScreen
        draw={draw}
        storage={storage}
        nav={nav}
        siteUrl="https://santa.example"
        focusHeadingOnMount={false}
        saved
        onEdit={vi.fn()}
        onNewDraw={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Send to Ann' }));
    expect(nav.share.mock.calls[0]?.[0].text).toContain(
      `\nhttps://santa.example/r#${draw.entries[0]?.ticket}\n`,
    );
  });

  it('still says nothing is being saved on the Send screen', async () => {
    const { user } = renderOrganise({ storage: createStorage(memoryStore(), false) });
    await addNames(user, 'Ann', 'Ben', 'Cy');
    await user.click(shuffleButton());
    await screen.findByText('0 of 3 sent');
    expect(screen.getByText(/this browser isn't saving anything/i)).toBeInTheDocument();
  });

  it('marks hints over 200 characters and blocks Shuffle', async () => {
    const { user } = renderOrganise();
    await addNames(user, 'Ann', 'Ben', 'Cy');
    await user.click(screen.getByRole('button', { name: 'Add gift hints for Ann' }));
    const field = screen.getByLabelText('Gift hints for Ann');
    fireEvent.change(field, { target: { value: 'x'.repeat(201) } });
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText(/hints can be up to 200 characters/)).toBeInTheDocument();
    expect(shuffleButton()).toHaveAttribute('aria-disabled', 'true');
  });

  it('counts the group name the way the limit does, without extra spaces', () => {
    renderOrganise();
    fireEvent.change(screen.getByLabelText('Group name (optional)'), {
      target: { value: `${'x'.repeat(30)}     ${'x'.repeat(29)}` },
    });
    expect(screen.getByText('60/60')).toBeInTheDocument();
  });

  it('recovers when encryption fails halfway through a shuffle', async () => {
    const { user, storage } = renderOrganise();
    await addNames(user, 'Ann', 'Ben', 'Cy');
    vi.spyOn(crypto.subtle, 'encrypt').mockRejectedValue(new Error('broken'));
    await user.click(shuffleButton());
    expect(await screen.findByText(/can't make secret links/i)).toBeInTheDocument();
    expect(shuffleButton()).toHaveTextContent('Shuffle & match');
    expect(storage.loadDraw()).toBeNull();
  });
});
