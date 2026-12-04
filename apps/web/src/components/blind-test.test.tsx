// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ROUND_PAIRS } from '@trombone-synth/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BlindTest } from './blind-test';

const ROUND = 'a'.repeat(32);
const pairNumbered = (index: number) => ({
  round: ROUND,
  id: index.toString(16).padStart(32, '0'),
  a: `/api/v1/listening/clips/${'1'.repeat(23)}${String(index)}`,
  b: `/api/v1/listening/clips/${'2'.repeat(23)}${String(index)}`,
  seconds: 9,
});
const revealed = {
  a: { source: 'sampled', variant: null },
  b: { source: 'mine', variant: 'larger' },
};

type Answer = { status: number; body: unknown };

/** The API, answering pairs in turn and votes as told; each request is kept. */
function api(votes: Answer[] = []) {
  const requests: { url: string; body: unknown }[] = [];
  let pairs = 0;
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    requests.push({ url, body: JSON.parse(String(init?.body ?? '{}')) });
    if (url.endsWith('/pairs')) {
      pairs += 1;
      return Promise.resolve(Response.json(pairNumbered(pairs), { status: 201 }));
    }
    const { status, body } = votes.shift() ?? { status: 200, body: revealed };
    return Promise.resolve(Response.json(body, { status }));
  });
  return requests;
}

const press = (name: string | RegExp) => {
  fireEvent.click(screen.getByRole('button', { name }));
};
const hearBoth = () => {
  for (const name of ['Clip A', 'Clip B']) fireEvent.play(screen.getByLabelText(name));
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
    expect(vote.hasAttribute('disabled')).toBe(false);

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

  it('ends a round after its pairs, and starts another', async () => {
    const requests = api();
    render(<BlindTest />);
    press('Start a round');

    for (let index = 0; index < ROUND_PAIRS; index += 1) {
      await screen.findByRole('button', { name: 'A sounds more real' });
      hearBoth();
      press('A sounds more real');
      await screen.findByText('You picked A');
      if (index < ROUND_PAIRS - 1) press('Next pair');
    }

    expect(screen.getByText('That is the end of the round. Thank you.')).toBeDefined();
    expect(screen.getByRole('link', { name: 'See the results' }).getAttribute('href')).toBe(
      '/blind-test/results',
    );
    press('Play another round');
    await screen.findByRole('button', { name: 'A sounds more real' });
    expect(requests.at(-1)).toEqual({ url: '/api/v1/listening/pairs', body: {} });
  });

  it('lets a vote made too soon be made again on the same pair', async () => {
    const message = 'Listen to both clips before choosing.';
    api([{ status: 422, body: { statusCode: 422, message } }]);
    render(<BlindTest />);
    press('Start a round');
    await screen.findByRole('button', { name: 'A sounds more real' });
    hearBoth();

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
    hearBoth();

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
