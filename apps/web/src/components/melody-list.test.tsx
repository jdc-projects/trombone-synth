// @vitest-environment jsdom
import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MelodyList, type MarkedModel } from './melody-list';
import { renderWithQueries } from './test-query';

const melody = (id: string, title: string) => ({
  id,
  title,
  group: 'public-domain',
  source: 'Traditional',
  licence: 'Public domain',
  durationSeconds: 12,
  recordings: [],
});

/** The API: two melodies, the first of them kept for `kept`'s voice and variant. */
function api(kept: number) {
  const fetch = vi.fn((url: string) => {
    if (url === '/api/v1/melodies') {
      return Promise.resolve(
        Response.json({
          melodies: [melody('ode-to-joy', 'Ode to Joy'), melody('frere-jacques', 'Frère Jacques')],
        }),
      );
    }
    if (url.startsWith('/api/v1/renders/kept')) {
      return kept === 200
        ? Promise.resolve(Response.json({ melodies: ['ode-to-joy'] }))
        : Promise.resolve(new Response(null, { status: kept }));
    }
    // A melody's MIDI, for its thumbnail: none needed here.
    return Promise.resolve(new Response(null, { status: 404 }));
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

const marked: MarkedModel = {
  voice: 'professional',
  variant: 'larger',
  name: 'professional model (larger)',
};

describe('The melody list', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('marks the melodies already rendered by the model', async () => {
    const fetch = api(200);

    renderWithQueries(
      <MelodyList selected={undefined} onSelect={() => undefined} marked={marked} />,
    );

    expect(
      await screen.findByRole('radio', {
        name: 'Ode to Joy (12 s), already rendered by the professional model (larger)',
      }),
    ).toBeDefined();
    expect(screen.getByRole('radio', { name: 'Frère Jacques (12 s)' })).toBeDefined();
    expect(screen.getAllByText('Rendered')).toHaveLength(1);
    expect(fetch).toHaveBeenCalledWith(
      '/api/v1/renders/kept?voice=professional&variant=larger',
      expect.anything(),
    );
  });

  it('marks none while that cannot be known', async () => {
    api(503);

    renderWithQueries(
      <MelodyList selected={undefined} onSelect={() => undefined} marked={marked} />,
    );

    expect(await screen.findByRole('radio', { name: 'Ode to Joy (12 s)' })).toBeDefined();
    expect(screen.queryByText('Rendered')).toBeNull();
  });
});
