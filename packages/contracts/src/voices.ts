import { z } from 'zod';

export const voiceIdSchema = z.enum(['professional', 'open', 'cup', 'harmon']);
export type VoiceId = z.infer<typeof voiceIdSchema>;

export const voiceSchema = z.object({
  id: voiceIdSchema,
  name: z.string(),
  model: z.enum(['professional', 'mine']),
});
export type Voice = z.infer<typeof voiceSchema>;

/** A model's variants: its size and how long it trained. `default` is the original model. */
export const variantIdSchema = z.enum(['default', 'longer', 'larger', 'larger-longer']);
export type VariantId = z.infer<typeof variantIdSchema>;

export const DEFAULT_VARIANT: VariantId = 'default';

/**
 * Every variant trained and deployed to the endpoint: those the app offers, and the second seed,
 * which repeats the default from another seed. The app never offers it; the listening test plays
 * it, as the noise any other variant's difference must beat.
 */
export const trainedVariantIdSchema = z.enum([...variantIdSchema.options, 'second-seed']);
export type TrainedVariantId = z.infer<typeof trainedVariantIdSchema>;

/** Each variant as the two choices it is made of. */
export const VARIANTS: readonly {
  id: VariantId;
  size: 'default' | 'larger';
  training: 'default' | 'longer';
}[] = [
  { id: 'default', size: 'default', training: 'default' },
  { id: 'longer', size: 'default', training: 'longer' },
  { id: 'larger', size: 'larger', training: 'default' },
  { id: 'larger-longer', size: 'larger', training: 'longer' },
];

/**
 * A voice as deployed: the release its default model came from, or null while it has none, and
 * every variant that is deployed.
 */
export const deployedVoiceSchema = voiceSchema.extend({
  modelVersion: z.string().min(1).nullable(),
  variants: z
    .array(z.object({ id: variantIdSchema, modelVersion: z.string().min(1) }))
    .max(VARIANTS.length),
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
