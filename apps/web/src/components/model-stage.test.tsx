// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react';
import type { VariantId, VoiceId } from '@trombone-synth/contracts';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Choice } from '../lib/choice';
import { useModelRender } from '../lib/use-model-render';
import { notesMovedNotice } from '../lib/listening';
import { ModelStage } from './model-stage';
import { renderWithQueries } from './test-query';

const library: Choice = { key: 'library:scale', name: 'scale', title: 'Scale', melody: 'scale' };
const upload: Choice = {
  key: 'upload:1',
  name: 'tune',
  title: 'tune.mid',
  midi: Uint8Array.of(1, 2, 3),
};

const curves = { frameRate: 250 as const, f0Hz: [220, 220, 233.08], loudnessDb: [-80, -20, -12] };
const respond = (body: unknown, status = 200) =>
  vi.fn(() => Promise.resolve(Response.json(body, { status })));

/** A model source as the listening panel shows it: the offer, then the render's progress. */
function Harness({
  choice = library,
  voice = 'professional',
  variant = 'default',
  trained = true,
  lookUp = false,
}: Readonly<{
  choice?: Choice;
  voice?: VoiceId;
  variant?: VariantId;
  trained?: boolean;
  lookUp?: boolean;
}>) {
  const [asked, setAsked] = useState(false);
  const { state, retry } = useModelRender(choice, voice, variant, asked, lookUp);
  return (
    <>
      <ModelStage
        state={state}
        model="professional model"
        trained={trained}
        onRender={() => {
          setAsked(true);
        }}
        onRetry={retry}
      />
      {'render' in state && <p>{notesMovedNotice(state.render)}</p>}
      {state.stage === 'ready' && <p>Ready: {state.job.modelVersion}</p>}
    </>
  );
}

const renderPress = () => {
  fireEvent.click(screen.getByRole('button', { name: /Render|Show what it would hear/ }));
};

describe('A model source', () => {
  beforeEach(() => {
    // jsdom has no Web Audio; a decoded render only needs to exist.
    vi.stubGlobal(
      'OfflineAudioContext',
      class {
        decodeAudioData = () => Promise.resolve({ duration: 2 });
      },
    );
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('asks for nothing until Render is pressed, as every render is paid for', async () => {
    const fetch = respond({ curves, notesMoved: 0, notesClamped: 0, job: null });
    vi.stubGlobal('fetch', fetch);

    renderWithQueries(<Harness />);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(fetch).not.toHaveBeenCalled();
    expect(screen.getByText(/a minute or two if the GPU has been asleep/)).toBeDefined();

    renderPress();
    expect(await screen.findByText('Every note is within this voice’s range.')).toBeDefined();
    expect(fetch).toHaveBeenCalledWith(
      '/api/v1/renders',
      expect.objectContaining({
        method: 'POST',
        body: '{"voice":"professional","melody":"scale"}',
      }),
    );
  });

  it('offers an untrained voice’s curves instead of a render', async () => {
    vi.stubGlobal('fetch', respond({ curves, notesMoved: 0, notesClamped: 0, job: null }));

    renderWithQueries(<Harness voice="cup" trained={false} />);
    expect(screen.getByText('The professional model isn’t trained yet.')).toBeDefined();
    renderPress();

    expect(await screen.findByText(/There’s no audio/)).toBeDefined();
  });

  it('sends an upload as base64', async () => {
    const fetch = respond({ curves, notesMoved: 0, notesClamped: 0, job: null });
    vi.stubGlobal('fetch', fetch);

    renderWithQueries(<Harness choice={upload} />);
    renderPress();

    await vi.waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        '/api/v1/renders',
        expect.objectContaining({ body: '{"voice":"professional","midiBase64":"AQID"}' }),
      );
    });
  });

  it('asks for the chosen variant', async () => {
    const fetch = respond({ curves, notesMoved: 0, notesClamped: 0, job: null });
    vi.stubGlobal('fetch', fetch);

    renderWithQueries(<Harness variant="larger-longer" />);
    renderPress();

    await vi.waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        '/api/v1/renders',
        expect.objectContaining({
          body: '{"voice":"professional","variant":"larger-longer","melody":"scale"}',
        }),
      );
    });
  });

  it.each([
    [0, 1, '1 note did not fit this voice’s range, so held at its edge.'],
    [1, 0, '1 note moved by octaves to fit this voice’s range.'],
    [
      3,
      1,
      '3 notes moved by octaves to fit this voice’s range. 1 note still did not fit, so held at its edge.',
    ],
  ])('reports %d moved and %d clamped', (notesMoved, notesClamped, notice) => {
    expect(notesMovedNotice({ curves, notesMoved, notesClamped, job: null })).toBe(notice);
  });

  it('says why the API refused a melody, without retrying', async () => {
    const fetch = respond({ statusCode: 422, message: 'The melody must last at most 60 s.' }, 422);
    vi.stubGlobal('fetch', fetch);

    renderWithQueries(<Harness />);
    renderPress();

    expect((await screen.findByRole('alert')).textContent).toBe(
      'This melody cannot be rendered: The melody must last at most 60 s.',
    );
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('offers a retry when the request fails', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 500 }))
      .mockResolvedValue(Response.json({ curves, notesMoved: 0, notesClamped: 0, job: null }));
    vi.stubGlobal('fetch', fetch);

    renderWithQueries(<Harness />);
    renderPress();
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Could not prepare this melody for the model.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('Every note is within this voice’s range.')).toBeDefined();
  });

  /** The API answers with a job, then its progress in turn, repeating the last. */
  function api(...progress: unknown[]) {
    const job = progress[0];
    const fetch = vi.fn((url: string) => {
      if (url === '/api/v1/renders') {
        return Promise.resolve(
          Response.json({ curves, notesMoved: 0, notesClamped: 0, job }, { status: 202 }),
        );
      }
      if (url.endsWith('/audio')) return Promise.resolve(new Response(new Uint8Array(4)));
      const next = progress.length > 1 ? progress.shift() : progress[0];
      return Promise.resolve(Response.json(next));
    });
    vi.stubGlobal('fetch', fetch);
    return fetch;
  }

  it('explains a cold start, then fetches the model’s audio', async () => {
    const fetch = api(
      { id: 'j1', status: 'starting', elapsedSeconds: 12 },
      { id: 'j1', status: 'completed', elapsedSeconds: 40, modelVersion: 'model-professional-1' },
    );

    renderWithQueries(<Harness />);
    renderPress();

    expect(
      await screen.findByText(/sleeps when nobody is using it/, {}, { timeout: 3000 }),
    ).toBeDefined();
    expect(screen.getByText('Starting the GPU').getAttribute('aria-current')).toBe('step');
    expect(
      await screen.findByText('Ready: model-professional-1', {}, { timeout: 3000 }),
    ).toBeDefined();
    expect(fetch).toHaveBeenCalledWith('/api/v1/renders/j1/audio', expect.anything());
  });

  it('shows the model rendering', async () => {
    api({ id: 'j1', status: 'running', elapsedSeconds: 3 });

    renderWithQueries(<Harness />);
    renderPress();

    expect(
      (await screen.findByText('Rendering', {}, { timeout: 3000 })).getAttribute('aria-current'),
    ).toBe('step');
  });

  it('says why a render failed and starts another on retry', async () => {
    const fetch = api({
      id: 'j1',
      status: 'failed',
      elapsedSeconds: 5,
      error: 'No worker became available in time.',
    });

    renderWithQueries(<Harness />);
    renderPress();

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

    renderWithQueries(<Harness />);
    renderPress();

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

    renderWithQueries(<Harness />);
    renderPress();

    expect(
      (await screen.findByText(/Lost track of this render/, {}, { timeout: 8000 })).getAttribute(
        'role',
      ),
    ).toBe('alert');
    const asked = fetch.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 1500));
    expect(fetch.mock.calls.length).toBe(asked);
  }, 15_000);

  describe('with a render already kept', () => {
    const kept = {
      id: 'kept-1',
      status: 'completed',
      elapsedSeconds: 0,
      modelVersion: 'model-professional-1',
    };

    /** The API's lookup answers `render`; audio is served; nothing else should be asked. */
    function lookupApi(lookup: () => Response) {
      const fetch = vi.fn((url: string) => {
        if (url === '/api/v1/renders/lookup') return Promise.resolve(lookup());
        if (url.endsWith('/audio')) return Promise.resolve(new Response(new Uint8Array(4)));
        return Promise.resolve(
          Response.json({ curves, notesMoved: 0, notesClamped: 0, job: null }, { status: 200 }),
        );
      });
      vi.stubGlobal('fetch', fetch);
      return fetch;
    }

    it('plays it without Render being pressed, starting nothing', async () => {
      const fetch = lookupApi(() =>
        Response.json({ render: { curves, notesMoved: 0, notesClamped: 0, job: kept } }),
      );

      renderWithQueries(<Harness lookUp />);

      expect(await screen.findByText('Ready: model-professional-1')).toBeDefined();
      expect(screen.queryByRole('button', { name: /Render/ })).toBeNull();
      expect(fetch).toHaveBeenCalledWith(
        '/api/v1/renders/lookup',
        expect.objectContaining({
          method: 'POST',
          body: '{"voice":"professional","melody":"scale"}',
        }),
      );
      expect(fetch).toHaveBeenCalledWith('/api/v1/renders/kept-1/audio', expect.anything());
      expect(fetch.mock.calls.filter(([url]) => url === '/api/v1/renders')).toHaveLength(0);
    });

    it('says it is checking, then offers Render when none is kept', async () => {
      let answer: (response: Response) => void = () => undefined;
      const fetch = vi.fn(
        (url: string) =>
          new Promise<Response>((resolve) => {
            if (url === '/api/v1/renders/lookup') answer = resolve;
          }),
      );
      vi.stubGlobal('fetch', fetch);

      renderWithQueries(<Harness lookUp />);
      expect(await screen.findByText('Checking for a saved render…')).toBeDefined();
      answer(Response.json({ render: null }));

      expect(await screen.findByRole('button', { name: /Render/ })).toBeDefined();
      expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('asks for a render on retry when the kept one cannot be fetched', async () => {
      const fetch = vi.fn((url: string) => {
        if (url === '/api/v1/renders/lookup') {
          return Promise.resolve(
            Response.json({ render: { curves, notesMoved: 0, notesClamped: 0, job: kept } }),
          );
        }
        if (url.endsWith('/audio')) return Promise.resolve(new Response(null, { status: 404 }));
        return Promise.resolve(
          Response.json({ curves, notesMoved: 0, notesClamped: 0, job: null }, { status: 200 }),
        );
      });
      vi.stubGlobal('fetch', fetch);

      renderWithQueries(<Harness lookUp />);
      fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));

      await vi.waitFor(() => {
        expect(fetch.mock.calls.filter(([url]) => url === '/api/v1/renders')).toHaveLength(1);
      });
    });

    it('offers Render when the lookup fails', async () => {
      lookupApi(() => new Response(null, { status: 503 }));

      renderWithQueries(<Harness lookUp />);

      expect(await screen.findByRole('button', { name: /Render/ })).toBeDefined();
    });
  });
});
