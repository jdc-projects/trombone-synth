// @vitest-environment jsdom
import { cleanup, screen } from '@testing-library/react';
import type { Melody } from '@trombone-synth/contracts';
import { midiFile, note } from '@trombone-synth/performance/writing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Player } from './player';
import { renderWithQueries } from './test-query';

const melody: Melody = {
  id: 'scale',
  title: 'Scale',
  group: 'generated',
  source: 'Test',
  licence: 'Test',
  durationSeconds: 1,
};

describe('Player', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('fetches the melody, then offers playback and download', async () => {
    const midi = new Uint8Array(midiFile([note(0, 480, 60)]));
    const fetch = vi.fn(() => Promise.resolve(new Response(midi)));
    vi.stubGlobal('fetch', fetch);

    renderWithQueries(<Player melody={melody} source="pitch-reference" />);

    expect(screen.getByRole('status').textContent).toBe('Preparing Scale…');
    expect(await screen.findByRole('button', { name: 'Play' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Download' })).toBeDefined();
    expect(fetch).toHaveBeenCalledWith('/api/v1/melodies/scale/midi', expect.anything());
  });

  it.each([
    ['the request fails', () => new Response(null, { status: 404 })],
    ['the file is not MIDI', () => new Response('not midi')],
  ])('says so when %s', async (_, respond) => {
    vi.stubGlobal('fetch', () => Promise.resolve(respond()));

    renderWithQueries(<Player melody={melody} source="pitch-reference" />);

    expect((await screen.findByRole('alert')).textContent).toBe('Could not read this melody.');
  });

  it.each([
    ['cannot be fetched', () => new Response(null, { status: 404 })],
    ['is not a sound bank', () => new Response('<html></html>')],
  ])('says so when the sampled trombone %s', async (_, respond) => {
    const midi = new Uint8Array(midiFile([note(0, 480, 60)]));
    vi.stubGlobal('fetch', (url: string) =>
      Promise.resolve(url.endsWith('.sf3') ? respond() : new Response(midi)),
    );

    renderWithQueries(<Player melody={melody} source="sampled-trombone" />);

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Could not load the sampled trombone.',
    );
  });
});
