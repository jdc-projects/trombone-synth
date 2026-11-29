import type { VoiceId, VoiceManifest } from '@trombone-synth/contracts';

/**
 * Typical tenor trombone values, used for a voice until its model is trained and deployed, so the
 * conversion can be seen working first. A model's own manifest replaces them.
 */
const PROVISIONAL: Omit<VoiceManifest, 'id' | 'highestNote'> = {
  // E2, the lowest note in first position.
  lowestNote: 40,
  loudnessDb: { min: -45, max: -12 },
  silenceDb: -80,
  attack: { seconds: 0.05, progress: [0, 0.55, 0.85, 0.96, 1] },
  release: { seconds: 0.12, progress: [0, 0.45, 0.75, 0.92, 1] },
  transitions: {
    slurred: { seconds: 0.06, progress: [0, 0.1, 0.5, 0.9, 1] },
    tongued: { seconds: 0.02, progress: [0, 0.7, 1], gapSeconds: 0.03 },
  },
};

export const PROVISIONAL_MANIFESTS: Record<VoiceId, VoiceManifest> = {
  // F5, near the top of a professional's usual range.
  professional: { ...PROVISIONAL, id: 'professional', highestNote: 77 },
  // B♭4, the top of the range the test tunes are written for.
  open: { ...PROVISIONAL, id: 'open', highestNote: 70 },
  cup: { ...PROVISIONAL, id: 'cup', highestNote: 70 },
  harmon: { ...PROVISIONAL, id: 'harmon', highestNote: 70 },
};
