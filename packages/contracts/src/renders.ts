import { z } from 'zod';

import { FRAME_RATE_HZ, MAX_FRAMES } from './inference.ts';
import { melodyIdSchema } from './melodies.ts';
import { voiceIdSchema } from './voices.ts';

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

/** Render a library melody, or an uploaded MIDI file sent as base64. */
export const renderRequestSchema = z.union([
  z.strictObject({ voice: voiceIdSchema, melody: melodyIdSchema }),
  z.strictObject({ voice: voiceIdSchema, midiBase64 }),
]);
export type RenderRequest = z.infer<typeof renderRequestSchema>;

const curve = z.array(z.number()).min(1).max(MAX_FRAMES);

export const renderSchema = z.object({
  /** The curves sent to the model, at `frameRate` frames per second. */
  curves: z.object({ frameRate: z.literal(FRAME_RATE_HZ), f0Hz: curve, loudnessDb: curve }),
  /** Notes moved by whole octaves into the voice's range. */
  notesMoved: z.number().int().min(0),
  /** Notes that still did not fit after moving, so were held at the edge of the range. */
  notesClamped: z.number().int().min(0),
});
export type Render = z.infer<typeof renderSchema>;
