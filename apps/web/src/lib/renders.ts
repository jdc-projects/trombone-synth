import { errorSchema, renderSchema, type Render, type VoiceId } from '@trombone-synth/contracts';

import { renderRequest, type Choice } from './choice';

/** The API read the request and refused the melody, saying why. */
export class RenderRefused extends Error {}

/** Ask the API for the curves a voice's model would receive for the chosen melody. */
export async function requestRender(
  choice: Choice,
  voice: VoiceId,
  signal: AbortSignal,
): Promise<Render> {
  const response = await fetch('/api/v1/renders', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(renderRequest(choice, voice)),
    signal,
  });
  if (response.status === 422) {
    const { message } = errorSchema.parse(await response.json());
    throw new RenderRefused([message].flat().join(' '));
  }
  if (!response.ok) throw new Error(`Render request failed: ${String(response.status)}`);
  return renderSchema.parse(await response.json());
}
