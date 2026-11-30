// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Choice } from '../lib/choice';
import { ModelRender } from './model-render';
import { renderWithQueries } from './test-query';

const library: Choice = { key: 'library:scale', name: 'scale', title: 'Scale', melody: 'scale' };
const upload: Choice = {
  key: 'upload:1',
  name: 'tune',
  title: 'tune.mid',
  midi: Uint8Array.of(1, 2, 3),
};

const curves = { frameRate: 250, f0Hz: [220, 220, 233.08], loudnessDb: [-80, -20, -12] };
const respond = (body: unknown, status = 200) =>
  vi.fn(() => Promise.resolve(Response.json(body, { status })));

describe('ModelRender', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('asks for a library melody by id and shows the curves', async () => {
    const fetch = respond({ curves, notesMoved: 0, notesClamped: 0, job: null });
    vi.stubGlobal('fetch', fetch);

    renderWithQueries(<ModelRender choice={library} voice="cup" />);

    expect(screen.getByRole('status').textContent).toBe('Preparing Scale for the model…');
    expect(await screen.findByText('Every note is within this voice’s range.')).toBeDefined();
    expect((await screen.findByRole('figure', {}, { timeout: 5000 })).textContent).toContain(
      'Pitch from 220.0 to 233.1 Hz; loudness from -80.0 to -12.0 dB.',
    );
    expect(fetch).toHaveBeenCalledWith(
      '/api/v1/renders',
      expect.objectContaining({ method: 'POST', body: '{"voice":"cup","melody":"scale"}' }),
    );
  });

  it.each([
    [0, 1, '1 note did not fit this voice’s range, so held at its edge.'],
    [1, 0, '1 note moved by octaves to fit this voice’s range.'],
    [
      3,
      1,
      '3 notes moved by octaves to fit this voice’s range. 1 note still did not fit, so held at its edge.',
    ],
    [
      2,
      2,
      '2 notes moved by octaves to fit this voice’s range. 2 notes still did not fit, so held at its edge.',
    ],
  ])('reports %d moved and %d clamped', async (notesMoved, notesClamped, notice) => {
    vi.stubGlobal('fetch', respond({ curves, notesMoved, notesClamped, job: null }));

    renderWithQueries(<ModelRender choice={upload} voice="professional" />);

    expect(await screen.findByText(notice)).toBeDefined();
  });

  it('sends an upload as base64', async () => {
    const fetch = respond({ curves, notesMoved: 0, notesClamped: 0, job: null });
    vi.stubGlobal('fetch', fetch);

    renderWithQueries(<ModelRender choice={upload} voice="professional" />);

    await screen.findByRole('figure', {}, { timeout: 5000 });
    expect(fetch).toHaveBeenCalledWith(
      '/api/v1/renders',
      expect.objectContaining({ body: '{"voice":"professional","midiBase64":"AQID"}' }),
    );
  });

  it('says why the API refused a melody, without retrying', async () => {
    const fetch = respond({ statusCode: 422, message: 'The melody must last at most 60 s.' }, 422);
    vi.stubGlobal('fetch', fetch);

    renderWithQueries(<ModelRender choice={upload} voice="professional" />);

    expect((await screen.findByRole('alert')).textContent).toBe(
      'This melody cannot be rendered: The melody must last at most 60 s.',
    );
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('offers a retry when the request fails', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 500 }))
      .mockResolvedValue(Response.json({ curves, notesMoved: 0, notesClamped: 0, job: null }));
    vi.stubGlobal('fetch', fetch);

    renderWithQueries(<ModelRender choice={library} voice="open" />);

    expect((await screen.findByRole('alert', {}, { timeout: 3000 })).textContent).toBe(
      'Could not prepare this melody for the model.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('figure', {}, { timeout: 5000 })).toBeDefined();
  });

  /** The API answering the render, then each progress request in turn. */
  function api(...progress: unknown[]) {
    const job = { id: 'j1', status: 'queued', elapsedSeconds: 0 };
    const fetch = vi.fn((url: string) => {
      if (url === '/api/v1/renders') {
        return Promise.resolve(
          Response.json({ curves, notesMoved: 0, notesClamped: 0, job }, { status: 202 }),
        );
      }
      const next = progress.length > 1 ? progress.shift() : progress[0];
      return Promise.resolve(Response.json(next));
    });
    vi.stubGlobal('fetch', fetch);
    return fetch;
  }

  it('explains a cold start, then plays and offers the model’s audio', async () => {
    api(
      { id: 'j1', status: 'starting', elapsedSeconds: 12 },
      { id: 'j1', status: 'completed', elapsedSeconds: 40, modelVersion: 'model-professional-1' },
    );

    renderWithQueries(<ModelRender choice={library} voice="professional" />);

    expect(
      await screen.findByText(/sleeps when nobody is using it/, {}, { timeout: 3000 }),
    ).toBeDefined();
    expect(screen.getByText('(12 s)')).toBeDefined();
    const audio = await screen.findByLabelText('The model’s render', {}, { timeout: 3000 });
    expect(audio.getAttribute('src')).toBe('/api/v1/renders/j1/audio');
    expect(
      screen.getByRole('link', { name: 'Download the audio (FLAC)' }).getAttribute('href'),
    ).toBe('/api/v1/renders/j1/audio');
    expect(screen.getByText('Rendered by model-professional-1.')).toBeDefined();
  });

  it('shows the model rendering', async () => {
    api({ id: 'j1', status: 'running', elapsedSeconds: 3 });

    renderWithQueries(<ModelRender choice={library} voice="professional" />);

    expect(await screen.findByText('The model is rendering…', {}, { timeout: 3000 })).toBeDefined();
  });

  it('says why a render failed and starts another on retry', async () => {
    const fetch = api({
      id: 'j1',
      status: 'failed',
      elapsedSeconds: 5,
      error: 'No worker became available in time.',
    });

    renderWithQueries(<ModelRender choice={library} voice="professional" />);

    expect((await screen.findByRole('alert', {}, { timeout: 3000 })).textContent).toBe(
      'The model could not render this melody: No worker became available in time.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await vi.waitFor(() => {
      expect(fetch.mock.calls.filter(([url]) => url === '/api/v1/renders')).toHaveLength(2);
    });
  });

  it('passes on why rendering is paused', async () => {
    vi.stubGlobal(
      'fetch',
      respond(
        { statusCode: 503, message: 'Rendering is paused to protect the demo’s budget.' },
        503,
      ),
    );

    renderWithQueries(<ModelRender choice={library} voice="professional" />);

    expect((await screen.findByRole('alert')).textContent).toBe(
      'This melody cannot be rendered: Rendering is paused to protect the demo’s budget.',
    );
  });

  it('stops asking and offers a retry when the render is lost', async () => {
    const fetch = vi.fn((url: string) =>
      Promise.resolve(
        url === '/api/v1/renders'
          ? Response.json(
              {
                curves,
                notesMoved: 0,
                notesClamped: 0,
                job: { id: 'j1', status: 'queued', elapsedSeconds: 0 },
              },
              { status: 202 },
            )
          : new Response(null, { status: 404 }),
      ),
    );
    vi.stubGlobal('fetch', fetch);

    renderWithQueries(<ModelRender choice={library} voice="professional" />);

    expect(
      (await screen.findByText(/Lost track of this render/, {}, { timeout: 8000 })).getAttribute(
        'role',
      ),
    ).toBe('alert');
    const asked = fetch.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 1500));
    expect(fetch.mock.calls.length).toBe(asked);
  }, 15_000);
});
