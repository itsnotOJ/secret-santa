// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildMessage, buildRevealLink } from '../lib/message.ts';
import { decodeFromPastedText, encodeTicket, type TicketPayload } from '../lib/ticket.ts';
import Reveal from './Reveal.tsx';

const ann: TicketPayload = {
  v: 1,
  from: 'Ann',
  to: 'Ben',
  hints: 'Likes jazz\nand dark chocolate',
  group: 'Office 2026',
};

async function ticketFor(payload: TicketPayload): Promise<string> {
  const result = await encodeTicket(payload);
  if (!result.ok) throw new Error('encode failed');
  return result.ticket;
}

/** Sets the address without firing hashchange, like opening the link fresh. */
function openAt(hash: string) {
  window.history.replaceState(null, '', `/r${hash}`);
}

function renderReveal(cryptoSupported = true) {
  const user = userEvent.setup();
  render(<Reveal cryptoSupported={cryptoSupported} />);
  return { user };
}

const revealButton = () => screen.getByRole('button', { name: 'Reveal my match' });

/** Moves the clock past the double-tap guard. */
let now = 0;
const waitOutDoubleTap = () => void (now += 1000);

beforeEach(() => {
  openAt('');
  now = 1_000_000;
  vi.spyOn(Date, 'now').mockImplementation(() => now);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Reveal: a valid link', () => {
  it('greets first and only shows the match after the tap', async () => {
    openAt(`#${await ticketFor(ann)}`);
    const { user } = renderReveal();

    const heading = await screen.findByRole('heading', { level: 1, name: 'Hi, Ann' });
    expect(heading).toHaveFocus();
    expect(screen.getByText('Office 2026')).toBeInTheDocument();
    expect(screen.getByText("Make sure nobody's looking over your shoulder.")).toBeInTheDocument();
    expect(screen.queryByText('Ben')).not.toBeInTheDocument();
    expect(document.title).toBe('Your Secret Santa');

    await user.click(revealButton());

    const match = screen.getByRole('heading', {
      level: 1,
      name: "You're the Secret Santa for Ben",
    });
    expect(match).toHaveFocus();
    expect(screen.getByRole('link', { name: 'Run your own Secret Santa' })).toHaveAttribute(
      'href',
      '/',
    );
    expect(document.title).toBe('Your Secret Santa');
  });

  it('leaves the ticket in the hash untouched', async () => {
    const ticket = await ticketFor(ann);
    openAt(`#${ticket}`);
    renderReveal();
    await screen.findByRole('heading', { name: 'Hi, Ann' });
    expect(window.location.hash).toBe(`#${ticket}`);
  });

  it('shows no group line when there is no group', async () => {
    openAt(`#${await ticketFor({ ...ann, group: '' })}`);
    renderReveal();
    await screen.findByRole('heading', { name: 'Hi, Ann' });
    expect(screen.queryByText('Office 2026')).not.toBeInTheDocument();
  });

  it('renders names as plain text', async () => {
    openAt(`#${await ticketFor({ ...ann, from: '<b>Ann</b>' })}`);
    renderReveal();
    expect(await screen.findByRole('heading', { name: 'Hi, <b>Ann</b>' })).toBeInTheDocument();
  });
});

describe('Reveal: hints card', () => {
  it('shows the hints with their line breaks when there are some', async () => {
    openAt(`#${await ticketFor(ann)}`);
    const { user } = renderReveal();
    await user.click(await screen.findByRole('button', { name: 'Reveal my match' }));

    const card = screen.getByRole('region', { name: 'Gift hints' });
    expect(card).toHaveTextContent('Likes jazz and dark chocolate', { normalizeWhitespace: true });
    expect(card.querySelector('p')?.textContent).toBe('Likes jazz\nand dark chocolate');
  });

  it('has no card when there are no hints', async () => {
    openAt(`#${await ticketFor({ ...ann, hints: '' })}`);
    const { user } = renderReveal();
    await user.click(await screen.findByRole('button', { name: 'Reveal my match' }));

    expect(screen.getByRole('heading', { name: /Ben/ })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Gift hints' })).not.toBeInTheDocument();
    expect(screen.queryByText('Gift hints')).not.toBeInTheDocument();
  });
});

describe('Reveal: hide it', () => {
  it('takes the name off the page, refocuses Reveal, and animates only the first time', async () => {
    openAt(`#${await ticketFor(ann)}`);
    const { user } = renderReveal();
    await user.click(await screen.findByRole('button', { name: 'Reveal my match' }));
    expect(screen.getByRole('main')).toHaveClass('reveal--animate');

    waitOutDoubleTap();
    await user.click(screen.getByRole('button', { name: 'Hide it' }));
    expect(screen.queryByText('Ben')).not.toBeInTheDocument();
    expect(screen.queryByText(/Likes jazz/)).not.toBeInTheDocument();
    expect(revealButton()).toHaveFocus();
    waitOutDoubleTap();

    await user.click(revealButton());
    expect(screen.getByRole('heading', { name: /Ben/ })).toBeInTheDocument();
    expect(screen.getByRole('main')).not.toHaveClass('reveal--animate');
  });

  it('does not bring the match back on a double-tap', async () => {
    openAt(`#${await ticketFor(ann)}`);
    const { user } = renderReveal();
    await user.click(await screen.findByRole('button', { name: 'Reveal my match' }));
    waitOutDoubleTap();
    await user.click(screen.getByRole('button', { name: 'Hide it' }));
    now += 200;
    await user.click(revealButton());
    expect(screen.queryByText('Ben')).not.toBeInTheDocument();
  });

  it('ignores a held Enter key on both buttons', async () => {
    openAt(`#${await ticketFor(ann)}`);
    const { user } = renderReveal();
    const reveal = await screen.findByRole('button', { name: 'Reveal my match' });
    // fireEvent returns false when the default action (the click) was prevented.
    expect(fireEvent.keyDown(reveal, { key: 'Enter', repeat: true })).toBe(false);
    expect(fireEvent.keyDown(reveal, { key: 'Enter' })).toBe(true);
    await user.click(reveal);
    const hide = screen.getByRole('button', { name: 'Hide it' });
    expect(fireEvent.keyDown(hide, { key: 'Enter', repeat: true })).toBe(false);
  });

  it('hides the match when leaving the page, so Back lands on the greeting', async () => {
    openAt(`#${await ticketFor(ann)}`);
    const { user } = renderReveal();
    await user.click(await screen.findByRole('button', { name: 'Reveal my match' }));
    act(() => void window.dispatchEvent(new Event('pagehide')));
    expect(screen.queryByText('Ben')).not.toBeInTheDocument();
    expect(revealButton()).toBeInTheDocument();
  });
});

describe('Reveal: paste screen', () => {
  const BAD =
    "That doesn't look like a full ticket. Copy the whole message again and paste it here.";

  it('is calm when there is no ticket at all', async () => {
    renderReveal();
    expect(screen.getByRole('heading', { level: 1, name: 'Open your Secret Santa' })).toBeVisible();
    expect(screen.queryByText("Your link didn't open properly.")).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('does nothing on an empty submit', async () => {
    const { user } = renderReveal();
    await user.click(screen.getByRole('button', { name: 'Open my ticket' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('explains a bad link, then shows the inline error for a bad paste', async () => {
    const ticket = await ticketFor(ann);
    openAt(`#${ticket.slice(0, -10)}`); // cut off by a chat app
    const { user } = renderReveal();

    expect(await screen.findByText("Your link didn't open properly.")).toBeInTheDocument();
    const field = screen.getByLabelText('Your message');
    expect(field).not.toHaveAttribute('aria-invalid');

    await user.type(field, 'hello, this is not a ticket');
    await user.click(screen.getByRole('button', { name: 'Open my ticket' }));

    const error = await screen.findByRole('alert');
    expect(error).toHaveTextContent(BAD);
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAccessibleDescription(BAD);
    expect(field).toHaveFocus();

    await user.type(field, '!');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('opens a whole pasted message and puts the ticket in the hash', async () => {
    const ticket = await ticketFor(ann);
    const message = buildMessage({
      group: ann.group,
      name: ann.from,
      link: buildRevealLink('https://santa.example', ticket),
    });
    const { user } = renderReveal();

    const field = screen.getByLabelText('Your message');
    fireEvent.change(field, { target: { value: message } });
    await user.click(screen.getByRole('button', { name: 'Open my ticket' }));

    expect(await screen.findByRole('heading', { name: 'Hi, Ann' })).toHaveFocus();
    expect(window.location.pathname).toBe('/r');
    expect(window.location.hash).toBe(`#${ticket}`);
    expect(window.location.search).toBe('');
  });

  it('asks for one message when two different ones are pasted', async () => {
    const old = buildRevealLink('https://santa.example', await ticketFor(ann));
    const newer = buildRevealLink('https://santa.example', await ticketFor({ ...ann, to: 'Dee' }));
    const { user } = renderReveal();
    fireEvent.change(screen.getByLabelText('Your message'), {
      target: { value: `${old}\n${newer}` },
    });
    await user.click(screen.getByRole('button', { name: 'Open my ticket' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'That has more than one ticket in it. Paste only the newest message.',
    );
    expect(window.location.hash).toBe('');
  });

  it('still opens the ticket when the browser refuses to change the address', async () => {
    const ticket = await ticketFor(ann);
    const { user } = renderReveal();
    vi.spyOn(window.history, 'replaceState').mockImplementation(() => {
      throw new Error('refused');
    });
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: ticket } });
    await user.click(screen.getByRole('button', { name: 'Open my ticket' }));
    expect(await screen.findByRole('heading', { name: 'Hi, Ann' })).toBeInTheDocument();
  });

  it('opens a bare ticket too', async () => {
    const ticket = await ticketFor(ann);
    const { user } = renderReveal();
    fireEvent.change(screen.getByLabelText('Your message'), { target: { value: ` ${ticket} ` } });
    await user.click(screen.getByRole('button', { name: 'Open my ticket' }));
    expect(await screen.findByRole('heading', { name: 'Hi, Ann' })).toBeInTheDocument();
  });
});

describe('Reveal: hashchange', () => {
  it('starts again, match hidden, when another link opens in the same tab', async () => {
    openAt(`#${await ticketFor(ann)}`);
    const { user } = renderReveal();
    await user.click(await screen.findByRole('button', { name: 'Reveal my match' }));
    expect(screen.getByRole('heading', { name: /Ben/ })).toBeInTheDocument();

    const cy = await ticketFor({ ...ann, from: 'Cy', to: 'Dee', hints: '' });
    act(() => {
      openAt(`#${cy}`);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });

    expect(await screen.findByRole('heading', { name: 'Hi, Cy' })).toHaveFocus();
    expect(screen.queryByText('Ben')).not.toBeInTheDocument();
    expect(screen.queryByText('Dee')).not.toBeInTheDocument();

    waitOutDoubleTap();
    await user.click(revealButton());
    expect(screen.getByRole('heading', { name: /Dee/ })).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveClass('reveal--animate'); // a new ticket animates again
  });

  it.each(['link', 'paste'])(
    'ignores a slow earlier %s that finishes after a newer link',
    async (via) => {
      const first = await ticketFor(ann);
      const second = await ticketFor({ ...ann, from: 'Cy', to: 'Dee' });
      // The first decode is held until the test opens the gate, after the second has landed.
      let openGate = () => {};
      const gate = new Promise<void>((resolve) => (openGate = resolve));
      const firstReturned = vi.fn();
      const decode = async (text: string) => {
        const result = await decodeFromPastedText(text);
        if (text.includes(first)) {
          await gate;
          firstReturned();
        }
        return result;
      };
      if (via === 'link') openAt(`#${first}`);
      render(<Reveal cryptoSupported decode={decode} />);
      if (via === 'paste') {
        fireEvent.change(screen.getByLabelText('Your message'), { target: { value: first } });
        fireEvent.click(screen.getByRole('button', { name: 'Open my ticket' }));
      }
      act(() => {
        openAt(`#${second}`);
        window.dispatchEvent(new HashChangeEvent('hashchange'));
      });
      await screen.findByRole('heading', { name: 'Hi, Cy' });

      await act(async () => {
        openGate();
        await vi.waitFor(() => expect(firstReturned).toHaveBeenCalled());
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      expect(screen.getByRole('heading', { name: 'Hi, Cy' })).toBeInTheDocument();
      expect(window.location.hash).toBe(`#${second}`);
    },
  );

  it('clears the paste box when the link changes', async () => {
    const { user } = renderReveal();
    await user.type(screen.getByLabelText('Your message'), 'half a message');
    act(() => {
      openAt('#short');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(await screen.findByText("Your link didn't open properly.")).toBeInTheDocument();
    expect(screen.getByLabelText('Your message')).toHaveValue('');
  });
});

describe('Reveal: unsupported browser', () => {
  it('says so instead of offering the paste box', async () => {
    openAt(`#${await ticketFor(ann)}`);
    renderReveal(false);
    expect(screen.getByText(/This browser can't open Secret Santa tickets/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Your message')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Hi, Ann' })).not.toBeInTheDocument();
  });

  it.each(['link', 'paste'])('says so when decoding a %s reports it', async (via) => {
    if (via === 'link') openAt('#x');
    const user = userEvent.setup();
    render(<Reveal cryptoSupported decode={async () => ({ ok: false, error: 'unsupported' })} />);
    if (via === 'paste') {
      await user.type(screen.getByLabelText('Your message'), 'x');
      await user.click(screen.getByRole('button', { name: 'Open my ticket' }));
    }
    expect(await screen.findByText(/This browser can't open/)).toBeInTheDocument();
  });
});
