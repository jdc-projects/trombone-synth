import { z } from 'zod';

import { voiceIdSchema } from './voices.ts';

/** Control-curve frames per second. */
export const FRAME_RATE_HZ = 250;
const MAX_SECONDS = 60;
const MAX_FRAMES = FRAME_RATE_HZ * MAX_SECONDS;

const curve = z.array(z.number()).min(1).max(MAX_FRAMES);

/** Input of the inference worker, version 1. */
export const inferenceRequestSchema = z.strictObject({
  version: z.literal(1),
  voice: voiceIdSchema,
  f0Hz: curve,
  loudnessDb: curve,
});
export type InferenceRequest = z.infer<typeof inferenceRequestSchema>;
