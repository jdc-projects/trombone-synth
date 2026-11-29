import { z } from 'zod';

export const melodyGroupSchema = z.enum(['generated', 'public-domain', 'test']);
export type MelodyGroup = z.infer<typeof melodyGroupSchema>;

export const MELODY_ID_PATTERN = '^[a-z0-9-]{1,64}$';
export const melodyIdSchema = z.string().regex(new RegExp(MELODY_ID_PATTERN));

export const melodySchema = z.object({
  id: melodyIdSchema,
  title: z.string(),
  group: melodyGroupSchema,
  source: z.string(),
  licence: z.string(),
  durationSeconds: z.number().positive().max(60),
});
export type Melody = z.infer<typeof melodySchema>;

export const melodyListSchema = z.object({ melodies: z.array(melodySchema).max(100) });
export type MelodyList = z.infer<typeof melodyListSchema>;
