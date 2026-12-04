// @vitest-environment jsdom
import { cleanup, screen } from '@testing-library/react';
import type { ListeningResults } from '@trombone-synth/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { BlindTestResults } from './blind-test-results';
import { renderWithQueries } from './test-query';

const results: ListeningResults = {
  votes: 12,
  standings: [
    {
      source: 'mine',
      variant: 'larger',
      release: 'model-mine-2',
      strength: 1,
      low: 0,
      high: 2,
      votes: 12,
      overSampled: { picked: 9, of: 12 },
    },
    {
      source: 'sampled',
      variant: null,
      release: null,
      strength: 0,
      low: 0,
      high: 0,
      votes: 12,
      overSampled: null,
    },
  ],
};

const serve = (body: unknown, status = 200) => {
  vi.stubGlobal('fetch', () => Promise.resolve(Response.json(body, { status })));
};

describe('The blind test results', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('ranks each source against the sampled trombone', async () => {
    serve(results);
    renderWithQueries(<BlindTestResults />);

    const table = await screen.findByRole('table', { name: '12 votes so far, strongest first.' });
    const rows = screen.getAllByRole('row').map((row) => row.textContent);
    expect(rows.slice(1)).toEqual([
      'My model (larger)73 %50 % to 88 %9 of 1212',
      'The sampled tromboneThe baseline12',
    ]);
    // Nothing that would tell a listener which clip is which.
    expect(table.innerHTML).not.toMatch(/clips|audio/);
  });

  it('keeps the last results on show when a refresh fails', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    serve(results);
    renderWithQueries(<BlindTestResults />);
    await screen.findByRole('table');

    serve({ statusCode: 503, message: 'Voting is unavailable just now.' }, 503);
    await vi.advanceTimersByTimeAsync(30_000);

    expect((await screen.findByRole('alert', {}, { timeout: 5000 })).textContent).toBe(
      'Voting is unavailable just now. These are the last results read.',
    );
    expect(screen.getByRole('table')).toBeDefined();
    vi.useRealTimers();
  });

  it('says when nobody has voted', async () => {
    serve({ votes: 0, standings: [] });
    renderWithQueries(<BlindTestResults />);

    expect(await screen.findByText('No votes yet. Be the first.')).toBeDefined();
  });

  it('passes on why the results cannot be read', async () => {
    serve({ statusCode: 503, message: 'Voting is unavailable just now.' }, 503);
    renderWithQueries(<BlindTestResults />);

    expect((await screen.findByRole('alert', {}, { timeout: 5000 })).textContent).toBe(
      'Voting is unavailable just now.',
    );
  });
});
