import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { CATALOG } from '@trombone-synth/library';
import { beforeAll, describe, expect, it } from 'vitest';

import { MelodiesService } from './melodies.service.ts';

describe('MelodiesService', () => {
  const recordings = mkdtempSync(path.join(tmpdir(), 'recordings-'));
  // A test tune in two voices, a melody that is not one, and a voice my model does not play.
  for (const name of [
    'open_low-tide',
    'harmon_low-tide',
    'open_ode-to-joy',
    'professional_clockwork',
  ])
    writeFileSync(path.join(recordings, `${name}.flac`), `fLaC ${name}`);
  const service = new MelodiesService(recordings);
  beforeAll(() => service.onModuleInit());

  it('lists the library in catalogue order with each duration', () => {
    const { melodies } = service.list();

    expect(melodies.map(({ id }) => id)).toEqual(CATALOG.map(({ id }) => id));
    expect(melodies.find(({ id }) => id === 'slide-showcase')).toMatchObject({
      title: 'Slide showcase',
      group: 'generated',
      durationSeconds: 14,
      recordings: [],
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

  it('offers the real recordings of test tunes in my voices only', () => {
    const recorded = Object.fromEntries(
      service.list().melodies.map(({ id, recordings: voices }) => [id, voices]),
    );

    expect(recorded['low-tide']).toEqual(['open', 'harmon']);
    expect(recorded['clockwork']).toEqual([]);
    expect(recorded['ode-to-joy']).toEqual([]);
    expect(Buffer.from(service.recording('low-tide', 'harmon') ?? []).toString()).toBe(
      'fLaC harmon_low-tide',
    );
    expect(service.recording('low-tide', 'cup')).toBeUndefined();
    expect(service.recording('ode-to-joy', 'open')).toBeUndefined();
  });
});
