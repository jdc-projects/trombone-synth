import { z } from 'zod';

import { variantIdSchema } from './voices.ts';

/** The assets of a model release, each with the digest GitHub reports for it. */
export const MODEL_ASSETS = ['model.safetensors', 'manifest.json', 'run.json'] as const;

export const modelNameSchema = z.enum(['professional', 'mine']);
export type ModelName = z.infer<typeof modelNameSchema>;

/**
 * Every variant that is trained and deployed: those the app offers, and a second seed of the
 * default, which measures how much two runs of the same settings differ. The app never offers it;
 * the evaluation and the listening test use it.
 */
export const trainedVariantSchema = z.enum([...variantIdSchema.options, 'second-seed']);
export type TrainedVariant = z.infer<typeof trainedVariantSchema>;

const digest = z.string().regex(/^sha256:[0-9a-f]{64}$/);

/** `model-<model>[-<variant>]-<hash>`: the default variant's tag names no variant. */
const NAMED = trainedVariantSchema.options.filter((variant) => variant !== 'default');
const TAG = new RegExp(
  `^model-(${modelNameSchema.options.join('|')})(?:-(${NAMED.join('|')}))?-[0-9a-f]{16}$`,
);

/** The model and variant a full release's tag names, or undefined if it is not one. */
export function parseReleaseTag(
  tag: string,
): { model: ModelName; variant: TrainedVariant } | undefined {
  const match = TAG.exec(tag);
  if (!match) return undefined;
  return {
    model: match[1] as ModelName,
    variant: (match[2] ?? 'default') as TrainedVariant,
  };
}

export const lockedModelSchema = z.strictObject({
  tag: z.string().regex(TAG),
  assets: z.strictObject({
    'model.safetensors': digest,
    'manifest.json': digest,
    'run.json': digest,
  }),
});
export type LockedModel = z.infer<typeof lockedModelSchema>;

/** One model's variants; one that is left out is not trained yet. */
const lockedVariants = z.partialRecord(trainedVariantSchema, lockedModelSchema);

/** `models.lock.json`: the release each variant of each model is deployed from. */
export const modelsLockSchema = z
  .strictObject({
    version: z.literal(2),
    models: z.strictObject({ professional: lockedVariants, mine: lockedVariants }),
  })
  .superRefine(({ models }, context) => {
    for (const [model, variants] of Object.entries(models)) {
      for (const [variant, locked] of Object.entries(variants)) {
        const named = parseReleaseTag(locked.tag);
        if (named?.model !== model || named.variant !== variant) {
          context.addIssue({
            code: 'custom',
            path: ['models', model, variant, 'tag'],
            message: `${locked.tag} is not a release of the ${model} model's ${variant} variant`,
          });
        }
      }
    }
  });
export type ModelsLock = z.infer<typeof modelsLockSchema>;
