import { createHash } from 'node:crypto';

import type { InferenceRequest } from '@trombone-synth/contracts';

/**
 * A render's name in storage, under its model tag: the renderer (the worker image), voice, variant
 * and curves. Rendering and looking up a render both use it, so they cannot disagree.
 */
export function renderHash(
  renderer: string,
  input: Pick<InferenceRequest, 'voice' | 'variant' | 'f0Hz' | 'loudnessDb'>,
): string {
  return createHash('sha256')
    .update(
      JSON.stringify([
        renderer,
        input.voice,
        input.variant ?? 'default',
        input.f0Hz,
        input.loudnessDb,
      ]),
    )
    .digest('hex');
}
