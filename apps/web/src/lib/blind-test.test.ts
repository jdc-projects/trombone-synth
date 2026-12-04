import type { Standing } from '@trombone-synth/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  castVote,
  chanceOverSampled,
  ListeningRefused,
  madeByName,
  requestPair,
  standingName,
} from './blind-test';

const standing = (overrides: Partial<Standing>): Standing => ({
  source: 'mine',
  variant: 'default',
  release: 'model-mine-1',
  strength: 0,
  low: -1,
  high: 1,
  votes: 10,
  overSampled: null,
  ...overrides,
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('madeByName', () => {
  it.each([
    [{ source: 'sampled', variant: null }, 'the sampled trombone'],
    [{ source: 'professional', variant: 'default' }, 'the professional model'],
    [{ source: 'mine', variant: 'larger-longer' }, 'my model (larger, trained longer)'],
    [{ source: 'mine', variant: 'second-seed' }, 'my model (trained again from another seed)'],
  ] as const)('names %o', (made, name) => {
    expect(madeByName(made)).toBe(name);
  });
});

describe('standingName', () => {
  it('starts with a capital', () => {
    expect(standingName(standing({ variant: 'longer' }))).toBe('My model (trained longer)');
  });

  it('names a release no longer deployed by its release', () => {
    expect(standingName(standing({ variant: null, release: 'model-mine-0' }))).toBe(
      'My model, model-mine-0',
    );
  });

  it('names the sampled trombone alone', () => {
    expect(standingName(standing({ source: 'sampled', variant: null, release: null }))).toBe(
      'The sampled trombone',
    );
  });
});

describe('chanceOverSampled', () => {
  it('reads a strength as a chance of being picked over the sampled trombone', () => {
    expect(chanceOverSampled(standing({ strength: 0, low: -1, high: 1 }))).toEqual({
      chance: '50 %',
      range: '27 % to 73 %',
    });
  });
});

describe('the listening client', () => {
  it('asks for the next pair of a round', async () => {
    const pair = { round: 'a'.repeat(32), id: 'b'.repeat(32), a: '/a', b: '/b', seconds: 9 };
    const fetch = vi.fn(() => Promise.resolve(Response.json(pair, { status: 201 })));
    vi.stubGlobal('fetch', fetch);

    expect(await requestPair(pair.round)).toEqual(pair);
    expect(fetch).toHaveBeenCalledWith(
      '/api/v1/listening/pairs',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ round: pair.round }) }),
    );
  });

  it('passes on a refusal in the API’s own words, with its status', async () => {
    const body = { statusCode: 422, message: 'Listen to both clips before choosing.' };
    vi.stubGlobal('fetch', () => Promise.resolve(Response.json(body, { status: 422 })));

    const error = await castVote('c'.repeat(32), 'a').catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ListeningRefused);
    expect(error).toMatchObject({ message: body.message, status: 422 });
  });

  it('explains a refusal from the edge, which has no message of the API’s', async () => {
    vi.stubGlobal('fetch', () =>
      Promise.resolve(new Response('<html>Too Many Requests</html>', { status: 429 })),
    );

    await expect(requestPair()).rejects.toMatchObject({
      message: 'Too many requests: try again in a minute.',
      status: 429,
    });
  });

  it('fails plainly on anything else', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('', { status: 500 })));

    await expect(requestPair()).rejects.toThrow('The listening test failed: 500');
  });
});
