import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { renderRequestSchema } from '@trombone-synth/contracts';
import { parseMelody } from '@trombone-synth/performance';
import { afterEach, describe, expect, it } from 'vitest';

import { newTune, smoke, smokeDatabase, smokeRender, smokeUntilPassing } from './smoke.ts';

const credentials = { username: 'reviewer', password: 'secret' };
const expected = `Basic ${Buffer.from('reviewer:secret').toString('base64')}`;
let server: Server | undefined;

/** A stand-in edge; `open` paths skip authentication, as a misconfigured route would. */
async function edge(options: { open?: string[]; failFirst?: number } = {}): Promise<string> {
  let refusals = options.failFirst ?? 0;
  server = createServer((request, response) => {
    const path = request.url ?? '';
    const allowed = options.open?.includes(path) || request.headers.authorization === expected;
    if (refusals > 0) {
      refusals -= 1;
      response.statusCode = 503;
    } else if (!allowed) response.statusCode = 401;
    else response.statusCode = path === '/metrics' ? 404 : 200;
    response.end();
  });
  await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
}

afterEach(() => {
  server?.close();
});

describe('smoke', () => {
  it('passes a protected, working deployment', async () => {
    const baseUrl = await edge();

    expect(await smoke({ baseUrl, ...credentials })).toEqual([]);
  });

  it('fails when a route is open to the public', async () => {
    const baseUrl = await edge({ open: ['/api/v1/health'] });

    expect(await smoke({ baseUrl, ...credentials })).toEqual([
      '/api/v1/health without credentials: expected 401, got 200',
    ]);
  });

  it('fails when the credential is not accepted', async () => {
    const baseUrl = await edge();

    const failures = await smoke({ baseUrl, username: 'reviewer', password: 'wrong' });

    expect(failures).toContain('/ with credentials: expected 200, got 401');
  });

  it('reports an unreachable deployment', async () => {
    const failures = await smoke({ baseUrl: 'http://127.0.0.1:1', ...credentials });

    expect(failures).toHaveLength(6);
  });

  it('retries while the edge catches up', async () => {
    const baseUrl = await edge({ failFirst: 4 });

    expect(await smokeUntilPassing({ baseUrl, ...credentials }, 3, 1)).toEqual([]);
  });

  it('still checks the closed routes once the open ones work', async () => {
    const baseUrl = await edge({ open: ['/'] });

    expect(await smokeUntilPassing({ baseUrl, ...credentials }, 3, 1)).toEqual([
      '/ without credentials: expected 401, got 200',
    ]);
  });
});

describe('smokeDatabase', () => {
  /** An API whose health reports each of `states` in turn, then the last for good. */
  async function api(states: (string | undefined)[]): Promise<string> {
    server = createServer((request, response) => {
      const database = states.length > 1 ? states.shift() : states[0];
      response.statusCode = request.headers.authorization === expected ? 200 : 401;
      response.end(JSON.stringify({ status: 'ok', ...(database ? { database } : {}) }));
    });
    await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve));
    return `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  }

  it('passes once the API reaches its database', async () => {
    const baseUrl = await api(['down', 'down', 'up']);

    expect(await smokeDatabase({ baseUrl, ...credentials }, 3, 1)).toEqual([]);
  });

  it('fails when the API never reaches it', async () => {
    const baseUrl = await api(['down']);

    expect(await smokeDatabase({ baseUrl, ...credentials }, 3, 1)).toEqual([
      'database: expected up, got down',
    ]);
  });

  it('fails when the API has no database', async () => {
    const baseUrl = await api(['none']);

    expect(await smokeDatabase({ baseUrl, ...credentials }, 1, 1)).toEqual([
      'database: expected up, got none',
    ]);
  });

  it('fails when the API does not report one', async () => {
    const baseUrl = await api([undefined]);

    expect(await smokeDatabase({ baseUrl, ...credentials }, 1, 1)).toEqual([
      'database: expected up, got not reported',
    ]);
  });

  it('reports an unreachable API', async () => {
    const failures = await smokeDatabase({ baseUrl: 'http://127.0.0.1:1', ...credentials }, 1, 1);

    expect(failures).toEqual([expect.stringMatching(/^database: expected up, got TypeError/)]);
  });
});

describe('smokeRender', () => {
  const target = { baseUrl: 'https://app.invalid', ...credentials };
  function api(
    options: {
      modelVersion?: string | null;
      statuses?: string[];
      audio?: string;
      rendered?: string;
      started?: string;
    } = {},
  ) {
    const statuses = [...(options.statuses ?? ['running', 'completed'])];
    const asked: string[] = [];
    const sent: unknown[] = [];
    const answer = (body: unknown, status = 200, bytes = new ArrayBuffer(0)) =>
      Promise.resolve({
        status,
        json: () => Promise.resolve(body),
        arrayBuffer: () => Promise.resolve(bytes),
      });
    const routes: Record<string, () => ReturnType<typeof answer>> = {
      '/api/v1/voices': () =>
        answer({
          voices: [
            {
              id: 'professional',
              modelVersion: 'modelVersion' in options ? options.modelVersion : 'v1',
            },
          ],
        }),
      '/api/v1/renders': () =>
        answer({ job: { id: 'j1', status: options.started ?? 'queued' } }, 202),
      '/api/v1/renders/j1/audio': () =>
        answer({}, 200, new TextEncoder().encode(options.audio ?? 'fLaC...').buffer),
      '/api/v1/renders/j1': () =>
        answer({
          status: statuses.length > 1 ? statuses.shift() : statuses[0],
          error: 'worker crashed',
          modelVersion: options.rendered ?? 'v1',
        }),
    };
    const fetcher = (url: URL, init?: RequestInit) => {
      asked.push(`${init?.method ?? 'GET'} ${url.pathname}`);
      if (typeof init?.body === 'string') sent.push(JSON.parse(init.body));
      return (routes[url.pathname] ?? (() => answer({}, 404)))();
    };
    return { fetcher, asked, sent };
  }

  it('renders a new tune each time and fetches its FLAC', async () => {
    const { fetcher, asked, sent } = api();

    expect(await smokeRender(target, { fetcher, pollMs: 0 })).toEqual([]);
    expect(asked).toContain('POST /api/v1/renders');
    expect(asked.at(-1)).toBe('GET /api/v1/renders/j1/audio');

    await smokeRender(target, { fetcher, pollMs: 0 });
    expect(sent.map((body) => renderRequestSchema.safeParse(body).success)).toEqual([true, true]);
    expect(sent[1]).not.toEqual(sent[0]);
  });

  it('sends a short tune the app can read', () => {
    const { notes, duration } = parseMelody(newTune());

    expect(notes).toHaveLength(4);
    expect(duration).toBeLessThanOrEqual(3);
  });

  it('fails when the render came from storage, so no worker was asked', async () => {
    expect(
      await smokeRender(target, { fetcher: api({ started: 'completed' }).fetcher, pollMs: 0 }),
    ).toEqual(['render: came from storage, not the worker']);
  });

  it('is skipped while the professional voice has no model', async () => {
    const { fetcher, asked } = api({ modelVersion: null });

    expect(await smokeRender(target, { fetcher })).toEqual([]);
    expect(asked).toEqual(['GET /api/v1/voices']);
  });

  it('reports a failed render, audio that is not FLAC, and one that never ends', async () => {
    expect(
      await smokeRender(target, { fetcher: api({ statuses: ['failed'] }).fetcher, pollMs: 0 }),
    ).toEqual(['render: failed: worker crashed']);
    expect(
      await smokeRender(target, { fetcher: api({ audio: 'RIFF' }).fetcher, pollMs: 0 }),
    ).toEqual(['render: the audio is not FLAC']);
    expect(
      await smokeRender(target, {
        fetcher: api({ statuses: ['queued'] }).fetcher,
        pollMs: 0,
        attempts: 3,
      }),
    ).toEqual(['render: not finished in six minutes']);
  });

  it('fails when the worker rendered with another model than the API reports', async () => {
    expect(
      await smokeRender(target, { fetcher: api({ rendered: 'v0' }).fetcher, pollMs: 0 }),
    ).toEqual(['render: made by v0, not v1']);
  });
});
