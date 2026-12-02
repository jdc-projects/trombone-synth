import {
  DEFAULT_VARIANT,
  variantIdSchema,
  VOICES,
  type VariantId,
  type VoiceId,
} from '@trombone-synth/contracts';

import { inMyVoice, SOURCE_IDS, type SourceId } from './sounds';

/** The choices kept in the page's address, so they can be shared and survive a reload. */
export interface Address {
  melody: string | undefined;
  source: SourceId;
  /** The voice for my model and my recordings. */
  voice: VoiceId;
  /** The variant of either model: its size and how long it trained. */
  variant: VariantId;
}

const MY_VOICES = new Set<string>(
  VOICES.filter(({ model }) => model === 'mine').map(({ id }) => id),
);
const SOURCES = new Set<string>(SOURCE_IDS);

const DEFAULT_SOURCE: SourceId = 'pitch-reference';
const DEFAULT_VOICE: VoiceId = 'open';

/** Read the choices, ignoring anything unknown. */
export function readAddress(params: URLSearchParams): Address {
  const source = params.get('source') ?? '';
  const voice = params.get('voice') ?? '';
  const variant = variantIdSchema.safeParse(params.get('variant'));
  return {
    melody: params.get('melody') ?? undefined,
    source: SOURCES.has(source) ? (source as SourceId) : DEFAULT_SOURCE,
    voice: MY_VOICES.has(voice) ? (voice as VoiceId) : DEFAULT_VOICE,
    variant: variant.success ? variant.data : DEFAULT_VARIANT,
  };
}

/**
 * The query string for the choices, leaving out defaults and the voice unless it applies. The
 * variant is kept whatever the source, so it is still chosen on coming back to a model.
 */
export function writeAddress({ melody, source, voice, variant }: Address): string {
  const params = new URLSearchParams();
  if (melody) params.set('melody', melody);
  if (source !== DEFAULT_SOURCE) params.set('source', source);
  if (inMyVoice(source) && voice !== DEFAULT_VOICE) params.set('voice', voice);
  if (variant !== DEFAULT_VARIANT) params.set('variant', variant);
  const query = params.toString();
  return query ? `?${query}` : '';
}
