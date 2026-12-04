import { z } from 'zod';

import { trainedVariantSchema } from './models-lock.ts';

/**
 * The blind listening test: pairs of clips of the same passage from different sources, a vote for
 * the one that sounds more like a real trombone, and the standings the votes give.
 */

/** Pairs a round plays; the page offers another round after it. */
export const ROUND_PAIRS = 10;

/** What made a clip, as a vote reveals and the results name it. */
export const listeningSourceSchema = z.enum(['sampled', 'professional', 'mine']);
export type ListeningSource = z.infer<typeof listeningSourceSchema>;

export const madeBySchema = z.object({
  source: listeningSourceSchema,
  /** The model's variant, or null for the sampled trombone. */
  variant: trainedVariantSchema.nullable(),
});
export type MadeBy = z.infer<typeof madeBySchema>;

const opaqueId = z.string().regex(/^[0-9a-f]{16,64}$/);

/** Ask for the next pair, in a round already begun or a new one. */
export const pairRequestSchema = z.strictObject({ round: opaqueId.optional() });
export type PairRequest = z.infer<typeof pairRequestSchema>;

/** A pair to judge: two clips, A and B, whose URLs say nothing about what made them. */
export const pairSchema = z.object({
  round: opaqueId,
  id: opaqueId,
  a: z.string().min(1),
  b: z.string().min(1),
  /** How long each clip lasts; a vote sooner than this is refused. */
  seconds: z.number().positive(),
});
export type Pair = z.infer<typeof pairSchema>;

export const voteRequestSchema = z.strictObject({
  pair: opaqueId,
  pick: z.enum(['a', 'b']),
});
export type VoteRequest = z.infer<typeof voteRequestSchema>;

/** Counted: what made A and what made B. */
export const voteResultSchema = z.object({ a: madeBySchema, b: madeBySchema });
export type VoteResult = z.infer<typeof voteResultSchema>;

/** One source's standing, by a Bradley–Terry fit over every vote. */
export const standingSchema = madeBySchema.extend({
  /** The model release, or null for the sampled trombone: releases never share a count. */
  release: z.string().nullable(),
  /**
   * Strength on a log scale, the sampled trombone at 0: a source 1 above another is picked over
   * it e:1, about 73 % of the time.
   */
  strength: z.number(),
  /** The 95 % interval of the strength. */
  low: z.number(),
  high: z.number(),
  /** Votes in pairs it was in. */
  votes: z.number().int().min(0),
  /** How often it was picked over the sampled trombone, of the times the two met; null if never. */
  overSampled: z
    .object({ picked: z.number().int().min(0), of: z.number().int().min(1) })
    .nullable(),
});
export type Standing = z.infer<typeof standingSchema>;

export const listeningResultsSchema = z.object({
  votes: z.number().int().min(0),
  /** Strongest first: the sampled trombone and each model release that has votes. */
  standings: z.array(standingSchema).max(200),
});
export type ListeningResults = z.infer<typeof listeningResultsSchema>;
