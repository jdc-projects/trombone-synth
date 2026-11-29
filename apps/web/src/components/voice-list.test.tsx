// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { VOICES } from '@trombone-synth/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { VoiceList } from './voice-list';

function renderList() {
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  render(
    <QueryClientProvider client={client}>
      <VoiceList />
    </QueryClientProvider>,
  );
}

describe('VoiceList', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('lists the voices returned by the API', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(Response.json({ voices: VOICES })));

    renderList();

    expect(await screen.findAllByRole('listitem')).toHaveLength(VOICES.length);
  });

  it('says so when the API fails', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response(null, { status: 500 })));

    renderList();

    expect(await screen.findByRole('alert')).toBeDefined();
  });
});
