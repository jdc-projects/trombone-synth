import { z } from 'zod';

import { FRAME_RATE_HZ } from './inference.ts';
import { voiceIdSchema } from './voices.ts';

/**
 * How a change unfolds: progress from 0 (where it starts) to 1 (where it ends), sampled evenly
 * from the first moment to the last.
 */
export const shapeSchema = z.strictObject({
  seconds: z.number().positive().max(2),
  progress: z.array(z.number().min(-1).max(2)).min(2).max(500),
});
export type Shape = z.infer<typeof shapeSchema>;

const midiNote = z.number().int().min(0).max(127);
const decibels = z.number().min(-160).max(20);

/** What the conversion needs to know about one voice, measured from its training audio. */
export const voiceManifestSchema = z
  .strictObject({
    id: voiceIdSchema,
    lowestNote: midiNote,
    highestNote: midiNote,
    loudnessDb: z.strictObject({ min: decibels, max: decibels }),
    silenceDb: decibels,
    attack: shapeSchema,
    release: shapeSchema,
    transitions: z.strictObject({
      slurred: shapeSchema,
      /** A tongued change also leaves at least `gapSeconds` between one note and the next. */
      tongued: shapeSchema.extend({ gapSeconds: z.number().min(0).max(0.5) }),
    }),
  })
  .refine(({ lowestNote, highestNote }) => highestNote - lowestNote >= 12, {
    message: 'The range must span at least an octave, so every note can be moved into it',
  })
  .refine(
    ({ loudnessDb, silenceDb }) => silenceDb < loudnessDb.min && loudnessDb.min < loudnessDb.max,
    {
      message: 'Silence must be below the loudness range, which must not be empty',
    },
  );
export type VoiceManifest = z.infer<typeof voiceManifestSchema>;

/** `manifest.json` in a model release, version 1. */
export const manifestSchema = z.strictObject({
  schemaVersion: z.literal(1),
  model: z.enum(['professional', 'mine']),
  sampleRate: z.literal(48_000),
  frameRate: z.literal(FRAME_RATE_HZ),
  codeHash: z.string().min(1),
  configHash: z.string().min(1),
  dataHash: z.string().min(1),
  commit: z.string().regex(/^[0-9a-f]{40}$/),
  voices: z.array(voiceManifestSchema).min(1).max(16),
});
export type Manifest = z.infer<typeof manifestSchema>;
