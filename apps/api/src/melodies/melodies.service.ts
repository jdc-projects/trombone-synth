import { Injectable, type OnModuleInit } from '@nestjs/common';
import type { Melody, MelodyList } from '@trombone-synth/contracts';
import { CATALOG, readMelodyFile } from '@trombone-synth/library';
import { parseMelody } from '@trombone-synth/performance';

interface Loaded {
  melody: Melody;
  midi: Uint8Array;
}

/** The library, read once at start-up; a file that cannot be read stops the API starting. */
@Injectable()
export class MelodiesService implements OnModuleInit {
  private readonly melodies = new Map<string, Loaded>();

  async onModuleInit(): Promise<void> {
    for (const entry of CATALOG) {
      const midi = await readMelodyFile(entry.id);
      const durationSeconds = Math.round(parseMelody(midi).duration * 100) / 100;
      this.melodies.set(entry.id, { melody: { ...entry, durationSeconds }, midi });
    }
  }

  list(): MelodyList {
    return { melodies: [...this.melodies.values()].map(({ melody }) => melody) };
  }

  midi(id: string): Uint8Array | undefined {
    return this.melodies.get(id)?.midi;
  }
}
