import { z } from 'zod';

export const voiceIdSchema = z.enum(['professional', 'open', 'cup', 'harmon']);
export type VoiceId = z.infer<typeof voiceIdSchema>;

export const voiceSchema = z.object({
  id: voiceIdSchema,
  name: z.string(),
  model: z.enum(['professional', 'mine']),
});
export type Voice = z.infer<typeof voiceSchema>;

export const voiceListSchema = z.object({ voices: z.array(voiceSchema).max(16) });
export type VoiceList = z.infer<typeof voiceListSchema>;

export const VOICES: readonly Voice[] = [
  { id: 'professional', name: 'Professional (open)', model: 'professional' },
  { id: 'open', name: 'Open', model: 'mine' },
  { id: 'cup', name: 'Cup mute', model: 'mine' },
  { id: 'harmon', name: 'Harmon mute', model: 'mine' },
];
