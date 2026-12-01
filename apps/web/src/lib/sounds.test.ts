// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { playable, sourcesFor, voicesFor } from './sounds';

describe('Sources', () => {
  it('offers the real recording only for a melody that was recorded', () => {
    expect(sourcesFor([])).not.toContain('recording');
    expect(sourcesFor(['cup'])).toContain('recording');
  });

  it('offers my model every voice of mine, and the recording only those recorded', () => {
    expect(voicesFor('mine', ['cup'])).toEqual(['open', 'cup', 'harmon']);
    expect(voicesFor('recording', ['cup', 'harmon'])).toEqual(['cup', 'harmon']);
  });

  it('plays something the melody has, whatever the address asks for', () => {
    expect(playable({ source: 'mine', voice: 'cup' }, [])).toEqual({
      source: 'mine',
      voice: 'cup',
    });
    expect(playable({ source: 'recording', voice: 'cup' }, [])).toEqual({
      source: 'pitch-reference',
      voice: 'cup',
    });
    expect(playable({ source: 'recording', voice: 'cup' }, ['open', 'harmon'])).toEqual({
      source: 'recording',
      voice: 'open',
    });
    expect(playable({ source: 'recording', voice: 'harmon' }, ['open', 'harmon'])).toEqual({
      source: 'recording',
      voice: 'harmon',
    });
  });
});
