import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { VOICES, type Melody, type MelodyList, type VoiceId } from '@trombone-synth/contracts';
import { CATALOG, readMelodyFile } from '@trombone-synth/library';
import { parseMelody } from '@trombone-synth/performance';

export const RECORDINGS_DIR = Symbol('RECORDINGS_DIR');

/** The voices a test tune was recorded in: those my model plays. */
const RECORDED_VOICES = VOICES.filter(({ model }) => model === 'mine').map(({ id }) => id);

interface Loaded {
  melody: Melody;
  midi: Uint8Array;
  recordings: Map<VoiceId, Uint8Array>;
}

/**
 * The library, and the real recordings of its test tunes (`<voice>_<id>.flac`), read once at
 * start-up; a file that cannot be read stops the API starting.
 */
@Injectable()
export class MelodiesService implements OnModuleInit {
  private readonly melodies = new Map<string, Loaded>();

  constructor(@Inject(RECORDINGS_DIR) private readonly recordingsDir: string) {}

  async onModuleInit(): Promise<void> {
    for (const entry of CATALOG) {
      const midi = await readMelodyFile(entry.id);
      const durationSeconds = Math.round(parseMelody(midi).duration * 100) / 100;
      const recordings = new Map<VoiceId, Uint8Array>();
      for (const voice of entry.group === 'test' ? RECORDED_VOICES : []) {
        const file = path.join(this.recordingsDir, `${voice}_${entry.id}.flac`);
        if (existsSync(file)) recordings.set(voice, await readFile(file));
      }
      const melody = { ...entry, durationSeconds, recordings: [...recordings.keys()] };
      this.melodies.set(entry.id, { melody, midi, recordings });
    }
  }

  list(): MelodyList {
    return { melodies: [...this.melodies.values()].map(({ melody }) => melody) };
  }

  midi(id: string): Uint8Array | undefined {
    return this.melodies.get(id)?.midi;
  }

  recording(id: string, voice: VoiceId): Uint8Array | undefined {
    return this.melodies.get(id)?.recordings.get(voice);
  }
}
