// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ROUND_PAIRS } from '@trombone-synth/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BlindTest } from './blind-test';

const ROUND = 'a'.repeat(32);
// Clips short enough that choosing opens at once: the API counts a vote half a second early.
const pairNumbered = (index: number, seconds = 0.4) => ({
  round: ROUND,
  id: index.toString(16).padStart(32, '0'),
  a: `/api/v1/listening/clips/${'1'.repeat(23)}${String(index)}`,
  b: `/api/v1/listening/clips/${'2'.repeat(23)}${String(index)}`,
  seconds,
});
const revealed = {
  a: { source: 'sampled', variant: null },
  b: { source: 'mine', variant: 'larger' },
};

type Answer = { status: number; body: unknown };

/** The API, answering pairs in turn (or as told) and votes as told; each request is kept. */
function api(votes: Answer[] = [], pairAnswers: Answer[] = [], seconds = 0.4) {
  const requests: { url: string; body: unknown }[] = [];
  let pairs = 0;
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    requests.push({ url, body: JSON.parse(String(init?.body ?? '{}')) });
    if (url.endsWith('/pairs')) {
      const told = pairAnswers.shift();
      if (told) return Promise.resolve(Response.json(told.body, { status: told.status }));
      pairs += 1;
      return Promise.resolve(Response.json(pairNumbered(pairs, seconds), { status: 201 }));
    }
    const { status, body } = votes.shift() ?? { status: 200, body: revealed };
    return Promise.resolve(Response.json(body, { status }));
  });
  return requests;
}

const press = (name: string | RegExp) => {
  fireEvent.click(screen.getByRole('button', { name }));
};
/** Plays both clips, then waits for choosing to open. */
const hearBoth = async () => {
  for (const name of ['Clip A', 'Clip B']) fireEvent.play(screen.getByLabelText(name));
  await waitFor(() => {
    expect(
      screen.getByRole('button', { name: 'A sounds more real' }).hasAttribute('disabled'),
    ).toBe(false);
  });
};

describe('The blind test', () => {
  beforeEach(() => {
    // jsdom does not play audio.
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('plays a pair, lets the listener choose once both are heard, and reveals them', async () => {
    const requests = api();
    render(<BlindTest />);

    press('Start a round');
    const vote = await screen.findByRole('button', { name: 'A sounds more real' });
    expect(screen.getByLabelText('Clip A').getAttribute('src')).toBe(pairNumbered(1).a);
    expect(vote.hasAttribute('disabled')).toBe(true);
    expect(screen.getByText('Listen to both clips to choose.')).toBeDefined();

    fireEvent.play(screen.getByLabelText('Clip A'));
    expect(vote.hasAttribute('disabled')).toBe(true);
    fireEvent.play(screen.getByLabelText('Clip B'));
    await waitFor(() => {
      expect(vote.hasAttribute('disabled')).toBe(false);
    });

    press('B sounds more real');
    expect(await screen.findByText('You picked B')).toBeDefined();
    expect(screen.getByText('A was the sampled trombone.')).toBeDefined();
    expect(screen.getByText('B was my model (larger).')).toBeDefined();
    expect(requests.at(-1)).toEqual({
      url: '/api/v1/listening/votes',
      body: { pair: pairNumbered(1).id, pick: 'b' },
    });

    press('Next pair');
    await screen.findByRole('button', { name: 'A sounds more real' });
    expect(requests.at(-1)).toEqual({ url: '/api/v1/listening/pairs', body: { round: ROUND } });
    expect(screen.getByRole('status').textContent).toBe(`Pair 2 of ${String(ROUND_PAIRS)}`);
  });

  const playRound = async () => {
    press('Start a round');
    for (let index = 0; index < ROUND_PAIRS; index += 1) {
      await screen.findByRole('button', { name: 'A sounds more real' });
      await hearBoth();
      press('A sounds more real');
      await screen.findByText('You picked A');
      if (index < ROUND_PAIRS - 1) press('Next pair');
    }
  };

  it('ends a round after its pairs, and starts another', async () => {
    const requests = api();
    render(<BlindTest />);
    await playRound();

    expect(screen.getByText('That is the end of the round. Thank you.')).toBeDefined();
    expect(screen.getByRole('link', { name: 'See the results' }).getAttribute('href')).toBe(
      '/blind-test/results',
    );
    press('Play another round');
    await screen.findByRole('button', { name: 'A sounds more real' });
    expect(requests.at(-1)).toEqual({ url: '/api/v1/listening/pairs', body: {} });
  });

  it('starts a new round afresh when its first pair is refused', async () => {
    const message = 'Too many pairs asked for: wait a minute.';
    const refused = { status: 429, body: { statusCode: 429, message } };
    const requests = api();
    render(<BlindTest />);
    await playRound();
    // The next request for a pair is refused, the one after answered.
    requests.splice(0);
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
      requests.push({ url, body: JSON.parse(String(init?.body ?? '{}')) });
      const answer = requests.length === 1 ? refused : { status: 201, body: pairNumbered(99) };
      return Promise.resolve(Response.json(answer.body, { status: answer.status }));
    });

    press('Play another round');
    await screen.findByRole('alert');
    press('Try again');
    await screen.findByRole('button', { name: 'A sounds more real' });

    expect(requests.map(({ body }) => body)).toEqual([{}, {}]);
  });

  it('opens choosing only once the clips could have been heard through', async () => {
    api([], [], 0.8);
    render(<BlindTest />);
    press('Start a round');
    const vote = await screen.findByRole('button', { name: 'A sounds more real' });
    for (const name of ['Clip A', 'Clip B']) fireEvent.play(screen.getByLabelText(name));

    expect(vote.hasAttribute('disabled')).toBe(true);
    await waitFor(() => {
      expect(vote.hasAttribute('disabled')).toBe(false);
    });
  });

  it('offers another pair when a clip cannot be loaded', async () => {
    api();
    render(<BlindTest />);
    press('Start a round');
    await screen.findByRole('button', { name: 'A sounds more real' });

    fireEvent.error(screen.getByLabelText('Clip B'));
    expect((await screen.findByRole('alert')).textContent).toContain('A clip could not be loaded.');
    press('Try again');

    await screen.findByRole('button', { name: 'A sounds more real' });
    expect(screen.getByLabelText('Clip A').getAttribute('src')).toBe(pairNumbered(2).a);
  });

  it.each([
    [422, 'Listen to both clips before choosing.'],
    [429, 'Too many votes: try again later.'],
  ])('lets a vote refused with %i be made again on the same pair', async (status, message) => {
    api([{ status, body: { statusCode: status, message } }]);
    render(<BlindTest />);
    press('Start a round');
    await screen.findByRole('button', { name: 'A sounds more real' });
    await hearBoth();

    press('A sounds more real');
    expect((await screen.findByRole('alert')).textContent).toContain(message);
    press('Try again');

    expect(screen.getByLabelText('Clip A').getAttribute('src')).toBe(pairNumbered(1).a);
    press('A sounds more real');
    expect(await screen.findByText('You picked A')).toBeDefined();
  });

  it('moves on to a new pair when the old one is gone', async () => {
    const message = 'No such pair, or it has been answered.';
    api([{ status: 404, body: { statusCode: 404, message } }]);
    render(<BlindTest />);
    press('Start a round');
    await screen.findByRole('button', { name: 'A sounds more real' });
    await hearBoth();

    press('A sounds more real');
    await screen.findByRole('alert');
    press('Try again');

    await screen.findByRole('button', { name: 'A sounds more real' });
    expect(screen.getByLabelText('Clip A').getAttribute('src')).toBe(pairNumbered(2).a);
  });

  it('says when the test is not ready', async () => {
    const message = 'The listening test is not ready yet.';
    vi.stubGlobal('fetch', () =>
      Promise.resolve(Response.json({ statusCode: 503, message }, { status: 503 })),
    );
    render(<BlindTest />);

    press('Start a round');

    expect((await screen.findByRole('alert')).textContent).toContain(message);
  });

  it('plays one clip at a time', async () => {
    api();
    const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause');
    render(<BlindTest />);
    press('Start a round');
    await screen.findByRole('button', { name: 'A sounds more real' });

    fireEvent.play(screen.getByLabelText('Clip B'));

    expect(pause.mock.contexts).toEqual([screen.getByLabelText('Clip A')]);
  });
});
