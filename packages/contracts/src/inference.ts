import { z } from 'zod';

import { trainedVariantSchema } from './models-lock.ts';
import { voiceIdSchema } from './voices.ts';

/** Control-curve frames per second. */
export const FRAME_RATE_HZ = 250;
/** The longest melody, in seconds, that is ever rendered. */
export const MAX_MELODY_SECONDS = 60;
export const MAX_FRAMES = FRAME_RATE_HZ * MAX_MELODY_SECONDS;

const curve = z.array(z.number()).min(1).max(MAX_FRAMES);

/** Input of the inference worker, version 1. */
export const inferenceRequestSchema = z.strictObject({
  version: z.literal(1),
  voice: voiceIdSchema,
  /** The default model when left out, as before there were variants. */
  variant: trainedVariantSchema.optional(),
  f0Hz: curve,
  loudnessDb: curve,
  /**
   * The trace the render belongs to, as Sentry's `sentry-trace` header gives it (trace id, span id,
   * sampled), so the worker's span joins it. Left out, the worker starts a trace of its own.
   */
  trace: z
    .strictObject({ sentryTrace: z.string().regex(/^[0-9a-f]{32}-[0-9a-f]{16}-[01]$/) })
    .optional(),
});
export type InferenceRequest = z.infer<typeof inferenceRequestSchema>;
