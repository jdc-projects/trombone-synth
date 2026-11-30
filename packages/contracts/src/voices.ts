import { z } from 'zod';

export const voiceIdSchema = z.enum(['professional', 'open', 'cup', 'harmon']);
export type VoiceId = z.infer<typeof voiceIdSchema>;

export const voiceSchema = z.object({
  id: voiceIdSchema,
  name: z.string(),
  model: z.enum(['professional', 'mine']),
});
export type Voice = z.infer<typeof voiceSchema>;

/** A voice as deployed: the release its model came from, or null while it has none. */
export const deployedVoiceSchema = voiceSchema.extend({
  modelVersion: z.string().min(1).nullable(),
});
export type DeployedVoice = z.infer<typeof deployedVoiceSchema>;

export const voiceListSchema = z.object({ voices: z.array(deployedVoiceSchema).max(16) });
export type VoiceList = z.infer<typeof voiceListSchema>;

export const VOICES: readonly Voice[] = [
  { id: 'professional', name: 'Professional (open)', model: 'professional' },
  { id: 'open', name: 'Open', model: 'mine' },
  { id: 'cup', name: 'Cup mute', model: 'mine' },
  { id: 'harmon', name: 'Harmon mute', model: 'mine' },
];
