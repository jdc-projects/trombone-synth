import { z } from 'zod';

/** The assets of a model release, each with the digest GitHub reports for it. */
export const MODEL_ASSETS = ['model.safetensors', 'manifest.json', 'run.json'] as const;

const digest = z.string().regex(/^sha256:[0-9a-f]{64}$/);

export const lockedModelSchema = z.strictObject({
  tag: z.string().regex(/^model-(professional|mine)-[0-9a-f]{16}$/),
  assets: z.strictObject({
    'model.safetensors': digest,
    'manifest.json': digest,
    'run.json': digest,
  }),
});
export type LockedModel = z.infer<typeof lockedModelSchema>;

/** `models.lock.json`: the release each model is deployed from; null until one is trained. */
export const modelsLockSchema = z.strictObject({
  version: z.literal(1),
  models: z.strictObject({
    professional: lockedModelSchema.nullable(),
    mine: lockedModelSchema.nullable(),
  }),
});
export type ModelsLock = z.infer<typeof modelsLockSchema>;
