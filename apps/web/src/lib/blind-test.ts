import {
  errorSchema,
  listeningResultsSchema,
  pairSchema,
  voteResultSchema,
  type ListeningResults,
  type MadeBy,
  type Pair,
  type Standing,
  type VoteResult,
} from '@trombone-synth/contracts';

import { variantName } from './variants';

/** The API refused, saying why in words meant for the listener: not ready, too soon, too many. */
export class ListeningRefused extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

const EXPLAINED = new Set([404, 422, 429, 503]);

/** Said when a refusal comes from the edge, not the API, so has no message of its own. */
const UNEXPLAINED: Record<number, string> = {
  429: 'Too many requests: try again in a minute.',
};
const UNAVAILABLE = 'The test is unavailable just now. Try again in a moment.';

async function answer<T>(response: Response, parse: (json: unknown) => T): Promise<T> {
  if (EXPLAINED.has(response.status)) {
    const body = errorSchema.safeParse(await response.json().catch(() => undefined));
    const message = body.success
      ? [body.data.message].flat().join(' ')
      : (UNEXPLAINED[response.status] ?? UNAVAILABLE);
    throw new ListeningRefused(message, response.status);
  }
  if (!response.ok) throw new Error(`The listening test failed: ${String(response.status)}`);
  return parse(await response.json());
}

const post = (url: string, body: unknown) =>
  fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

/** The next pair of a round, or the first of a new one. */
export async function requestPair(round?: string): Promise<Pair> {
  const response = await post('/api/v1/listening/pairs', round ? { round } : {});
  return answer(response, (json) => pairSchema.parse(json));
}

/** Counts a vote, and says what made A and B. */
export async function castVote(pair: string, pick: 'a' | 'b'): Promise<VoteResult> {
  const response = await post('/api/v1/listening/votes', { pair, pick });
  return answer(response, (json) => voteResultSchema.parse(json));
}

export async function fetchResults(): Promise<ListeningResults> {
  return answer(await fetch('/api/v1/listening/results'), (json) =>
    listeningResultsSchema.parse(json),
  );
}

const SOURCE_NAMES: Record<MadeBy['source'], string> = {
  sampled: 'the sampled trombone',
  professional: 'the professional model',
  mine: 'my model',
};

/** What made a clip, as a sentence names it: "my model (larger, trained longer)". */
export function madeByName({ source, variant }: Pick<MadeBy, 'source' | 'variant'>): string {
  const details =
    variant === 'second-seed' ? 'trained again from another seed' : variant && variantName(variant);
  return details ? `${SOURCE_NAMES[source]} (${details})` : SOURCE_NAMES[source];
}

/** The same, starting a line or a table row. */
const madeByTitle = (made: Pick<MadeBy, 'source' | 'variant'>) => {
  const name = madeByName(made);
  return name.charAt(0).toUpperCase() + name.slice(1);
};

/** A release no longer deployed has no variant to name; its release tells it apart. */
export const standingName = (standing: Standing) =>
  standing.release && standing.source !== 'sampled' && standing.variant === null
    ? `${madeByTitle(standing)}, ${standing.release}`
    : madeByTitle(standing);

const chance = (strength: number) => 1 / (1 + Math.exp(-strength));
const percent = (value: number) => `${String(Math.round(value * 100))} %`;

/**
 * A standing as a chance of being picked over the sampled trombone, which is what a strength
 * means: the sampled trombone itself is even with itself.
 */
export function chanceOverSampled({ strength, low, high }: Standing): {
  chance: string;
  range: string;
} {
  return {
    chance: percent(chance(strength)),
    range: `${percent(chance(low))} to ${percent(chance(high))}`,
  };
}
