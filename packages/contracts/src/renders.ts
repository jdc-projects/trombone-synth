import { z } from 'zod';

import { FRAME_RATE_HZ, MAX_FRAMES } from './inference.ts';
import { melodyIdSchema } from './melodies.ts';
import { variantIdSchema, voiceIdSchema } from './voices.ts';

/** The largest MIDI file a client may upload. */
export const MAX_UPLOAD_BYTES = 256 * 1024;

const TOO_BIG = 'The MIDI file must be at most 256 KiB';

/** Bytes encoded by base64: three for every four characters, less the padding. */
const decodedBytes = (base64: string) =>
  (base64.length / 4) * 3 - (base64.length - base64.replace(/=+$/, '').length);

const midiBase64 = z
  .base64()
  .min(1)
  .max(Math.ceil(MAX_UPLOAD_BYTES / 3) * 4, TOO_BIG)
  .refine((base64) => decodedBytes(base64) <= MAX_UPLOAD_BYTES, TOO_BIG);

/** Which model renders: the voice, and the variant of its model (the default if left out). */
const chosen = { voice: voiceIdSchema, variant: variantIdSchema.optional() };

/** Render a library melody, or an uploaded MIDI file sent as base64. */
export const renderRequestSchema = z.union([
  z.strictObject({ ...chosen, melody: melodyIdSchema }),
  z.strictObject({ ...chosen, midiBase64 }),
]);
export type RenderRequest = z.infer<typeof renderRequestSchema>;

const curve = z.array(z.number()).min(1).max(MAX_FRAMES);

/** A render's progress: waiting for a worker, a worker starting cold, rendering, done or not. */
export const renderStatusSchema = z.enum(['queued', 'starting', 'running', 'completed', 'failed']);
export type RenderStatus = z.infer<typeof renderStatusSchema>;

export const renderJobSchema = z.object({
  id: z.string().min(1),
  status: renderStatusSchema,
  /** Seconds since the render was asked for. */
  elapsedSeconds: z.number().min(0),
  /** Why it failed, when it did. */
  error: z.string().optional(),
  /** The model release that rendered it. */
  modelVersion: z.string().optional(),
});
export type RenderJob = z.infer<typeof renderJobSchema>;

export const renderSchema = z.object({
  /** The curves sent to the model, at `frameRate` frames per second. */
  curves: z.object({ frameRate: z.literal(FRAME_RATE_HZ), f0Hz: curve, loudnessDb: curve }),
  /** Notes moved by whole octaves into the voice's range. */
  notesMoved: z.number().int().min(0),
  /** Notes that still did not fit after moving, so were held at the edge of the range. */
  notesClamped: z.number().int().min(0),
  /** The model's render of the curves, or null while the voice has no deployed model. */
  job: renderJobSchema.nullable(),
});
export type Render = z.infer<typeof renderSchema>;
