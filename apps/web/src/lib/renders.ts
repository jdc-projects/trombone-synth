import { startNewTrace, startSpan } from '@sentry/browser';
import {
  DEFAULT_VARIANT,
  errorSchema,
  keptRendersSchema,
  renderJobSchema,
  renderLookupSchema,
  renderSchema,
  type Render,
  type RenderJob,
  type VariantId,
  type VoiceId,
} from '@trombone-synth/contracts';

import { renderRequest, type Choice } from './choice';

/** The API read the request and refused it, saying why: a bad melody, or a limit. */
export class RenderRefused extends Error {}

/** Refusals whose message is meant for the person asking. */
const EXPLAINED = new Set([422, 429, 503]);

async function refusal(response: Response): Promise<RenderRefused> {
  const { message } = errorSchema.parse(await response.json());
  return new RenderRefused([message].flat().join(' '));
}

/**
 * Ask the API for the curves a voice's model receives for the chosen melody, which also starts
 * the model's render when the voice has that variant of its model deployed.
 */
export async function requestRender(
  choice: Choice,
  voice: VoiceId,
  variant: VariantId,
  signal: AbortSignal,
): Promise<Render> {
  // A trace of its own, from this request to the worker's render, apart from the page's others. Its
  // span is the trace's root: without one the trace is sent on unsampled, and so dropped.
  const response = await startNewTrace(() =>
    startSpan({ name: 'render', op: 'render.request' }, () =>
      fetch('/api/v1/renders', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(renderRequest(choice, voice, variant)),
        signal,
      }),
    ),
  );
  if (EXPLAINED.has(response.status)) throw await refusal(response);
  if (!response.ok) throw new Error(`Render request failed: ${String(response.status)}`);
  return renderSchema.parse(await response.json());
}

/**
 * The model's render of the chosen melody if it is already kept, with its curves; null if it is
 * not. Never starts a render, so costs nothing.
 */
export async function lookupRender(
  choice: Choice,
  voice: VoiceId,
  variant: VariantId,
  signal: AbortSignal,
): Promise<Render | null> {
  const response = await fetch('/api/v1/renders/lookup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(renderRequest(choice, voice, variant)),
    signal,
  });
  if (!response.ok) throw new Error(`Render lookup failed: ${String(response.status)}`);
  return renderLookupSchema.parse(await response.json()).render;
}

/** Which library melodies are rendered in the voice and variant; refreshed as renders finish. */
export const keptMelodiesKey = (voice: VoiceId, variant: VariantId) => [
  'kept-renders',
  voice,
  variant,
];

/** The library melodies whose render in the voice and variant is already kept. */
export async function fetchKeptMelodies(
  voice: VoiceId,
  variant: VariantId,
  signal: AbortSignal,
): Promise<string[]> {
  const query = new URLSearchParams(variant === DEFAULT_VARIANT ? { voice } : { voice, variant });
  const response = await fetch(`/api/v1/renders/kept?${query.toString()}`, { signal });
  if (!response.ok) throw new Error(`Kept renders request failed: ${String(response.status)}`);
  return keptRendersSchema.parse(await response.json()).melodies;
}

/** A render's progress. */
export async function renderProgress(id: string, signal: AbortSignal): Promise<RenderJob> {
  const response = await fetch(`/api/v1/renders/${encodeURIComponent(id)}`, { signal });
  if (!response.ok) throw new Error(`Render status failed: ${String(response.status)}`);
  return renderJobSchema.parse(await response.json());
}

export function renderAudioUrl(id: string): string {
  return `/api/v1/renders/${encodeURIComponent(id)}/audio`;
}
