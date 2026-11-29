import { CATALOG } from '@trombone-synth/library';
import { beforeAll, describe, expect, it } from 'vitest';

import { MelodiesService } from './melodies.service.ts';

describe('MelodiesService', () => {
  const service = new MelodiesService();
  beforeAll(() => service.onModuleInit());

  it('lists the library in catalogue order with each duration', () => {
    const { melodies } = service.list();

    expect(melodies.map(({ id }) => id)).toEqual(CATALOG.map(({ id }) => id));
    expect(melodies.find(({ id }) => id === 'slide-showcase')).toMatchObject({
      title: 'Slide showcase',
      group: 'generated',
      durationSeconds: 14,
    });
  });

  it('serves each MIDI file and nothing else', () => {
    expect(
      Buffer.from(service.midi('legato-phrase') ?? [])
        .subarray(0, 4)
        .toString(),
    ).toBe('MThd');
    expect(service.midi('nothing-here')).toBeUndefined();
    expect(service.midi('constructor')).toBeUndefined();
  });
});
