import type { DeployedVoice, Render, RenderJob } from '@trombone-synth/contracts';
import { describe, expect, it } from 'vitest';

import {
  browserReadiness,
  isTrained,
  modelReadiness,
  recordingReadiness,
  problemWith,
  saveFor,
  statusText,
} from './listening';
import { SoundBankError } from './sounds';

const buffer = { duration: 4 } as AudioBuffer;
const render: Render = {
  curves: { frameRate: 250, f0Hz: [220], loudnessDb: [-20] },
  notesMoved: 1,
  notesClamped: 0,
  job: null,
};
const job: RenderJob = {
  id: 'j1',
  status: 'completed',
  elapsedSeconds: 3,
  modelVersion: 'model-professional-1',
};
const fine = { isError: false, error: null };

describe('What the listening panel shows', () => {
  it('marks a browser source ready, failed, or still being made', () => {
    expect(browserReadiness({ ...fine, data: buffer }, false)).toBe('ready');
    expect(browserReadiness(fine, false)).toBe('working');
    expect(browserReadiness({ isError: true, error: new Error('x') }, false)).toBe('failed');
    expect(browserReadiness(fine, true)).toBe('failed');
  });

  it('marks a model source by how far its render has got', () => {
    expect(modelReadiness({ stage: 'idle' }, undefined)).toBe('idle');
    expect(modelReadiness({ stage: 'idle' }, false)).toBe('untrained');
    expect(modelReadiness({ stage: 'waiting', render, job }, true)).toBe('rendering');
    expect(modelReadiness({ stage: 'lost', render }, true)).toBe('failed');
  });

  it('knows a voice’s variant is trained only once the API says so', () => {
    const voices: DeployedVoice[] = [
      {
        id: 'professional',
        name: 'P',
        model: 'professional',
        modelVersion: 'm',
        variants: [
          { id: 'default', modelVersion: 'm' },
          { id: 'larger', modelVersion: 'l' },
        ],
      },
      { id: 'cup', name: 'Cup', model: 'mine', modelVersion: null, variants: [] },
    ];
    expect(isTrained(voices, 'professional')).toBe(true);
    expect(isTrained(voices, 'professional', 'larger')).toBe(true);
    expect(isTrained(voices, 'professional', 'longer')).toBe(false);
    expect(isTrained(voices, 'cup')).toBe(false);
    expect(isTrained(undefined, 'cup')).toBeUndefined();
  });

  it('saves a browser sound as WAV and a model’s render as its own FLAC', () => {
    expect(saveFor(undefined, undefined, 'scale-sine')).toBeUndefined();
    expect(saveFor(buffer, undefined, 'scale-pitch-reference')).toHaveProperty('onSave');
    expect(saveFor(buffer, job, 'scale-professional')).toEqual({
      href: '/api/v1/renders/j1/audio',
      fileName: 'scale-professional.flac',
    });
  });

  it('explains what stops a browser source', () => {
    const sounds = {
      'pitch-reference': fine,
      'sampled-trombone': { isError: true, error: new SoundBankError('404') },
      recording: { isError: true, error: new Error('404') },
    };
    expect(problemWith(true, 'pitch-reference', sounds)).toBe('Could not read this melody.');
    expect(problemWith(false, 'pitch-reference', sounds)).toBeUndefined();
    expect(problemWith(false, 'sampled-trombone', sounds)).toBe(
      'Could not load the sampled trombone.',
    );
    expect(
      problemWith(false, 'pitch-reference', {
        ...sounds,
        'pitch-reference': { isError: true, error: new Error('x') },
      }),
    ).toBe('Could not prepare this sound.');
    expect(problemWith(false, 'professional', sounds)).toBeUndefined();
    expect(problemWith(false, 'recording', sounds)).toBe('Could not load the recording.');
  });

  it('fetches the recording only once it is chosen', () => {
    expect(recordingReadiness(fine, false)).toBe('recorded');
    expect(recordingReadiness(fine, true)).toBe('working');
    expect(recordingReadiness({ ...fine, data: buffer }, true)).toBe('ready');
    expect(recordingReadiness({ isError: true, error: new Error('x') }, true)).toBe('failed');
  });

  it('announces progress, then the notes moved and the model release', () => {
    const base = {
      problem: undefined,
      melodyRead: true,
      title: 'Scale',
      sourceLabel: 'Sampled trombone',
      playable: false,
      isModel: false,
      render: undefined,
      ready: undefined,
    };
    expect(statusText({ ...base, melodyRead: false })).toBe('Preparing Scale…');
    expect(statusText(base)).toBe('Preparing the sampled trombone…');
    expect(statusText({ ...base, playable: true })).toBe('');
    expect(statusText({ ...base, problem: 'Broken' })).toBe('');
    expect(statusText({ ...base, isModel: true, render })).toBe(
      '1 note moved by octaves to fit this voice’s range.',
    );
    expect(statusText({ ...base, isModel: true, render, ready: job })).toBe(
      '1 note moved by octaves to fit this voice’s range. Rendered by model-professional-1.',
    );
  });
});
