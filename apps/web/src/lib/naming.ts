import { VOICES, type VariantId, type VoiceId } from '@trombone-synth/contracts';

import { inMyVoice, isModel, SOURCES, type SourceId } from './sounds';
import { variantName } from './variants';

const voiceName = (voice: VoiceId) => VOICES.find(({ id }) => id === voice)?.name ?? voice;

/** The parts that are there, joined. */
const joined = (parts: (string | undefined)[], separator: string) =>
  parts.filter((part) => part !== undefined).join(separator);

/** How the listening panel names the chosen model, for its offer and progress. */
export function modelName(source: SourceId, voice: VoiceId, variant: VariantId): string {
  const mine = source === 'mine';
  const details = joined(
    [mine ? voiceName(voice).toLowerCase() : undefined, variantName(variant)],
    '; ',
  );
  const name = mine ? 'model of my playing' : 'professional model';
  return details ? `${name} (${details})` : name;
}

/**
 * The source as the docked player names it, with the voice for my model or recording, and the
 * variant for a model.
 */
export function sourceLabel(source: SourceId, voice: VoiceId, variant: VariantId): string {
  return joined(
    [
      SOURCES[source].label,
      inMyVoice(source) ? voiceName(voice) : undefined,
      isModel(source) ? variantName(variant) : undefined,
    ],
    ', ',
  );
}
