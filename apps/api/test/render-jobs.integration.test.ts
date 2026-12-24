import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { renderJobSchema, renderSchema } from '@trombone-synth/contracts';
import type { Valkey } from 'iovalkey';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Endpoint, EndpointJob } from '../src/renders/endpoint.client.ts';
import { LIMITS, RenderJobs } from '../src/renders/render-jobs.ts';
import type { RenderStore } from '../src/renders/render-store.ts';
import { VALKEY } from '../src/renders/backends.ts';
import { RENDER_JOBS } from '../src/renders/renders.service.ts';
import { MODELS_DIR } from '../src/voices/voices.service.ts';
import { createTestApp } from './create-test-app.ts';
import { store, unreachableStore, unreachableValkey, valkey } from './support/backends.ts';

function models(): string {
  const folder = mkdtempSync(path.join(tmpdir(), 'models-'));
  mkdirSync(path.join(folder, 'professional'));
  writeFileSync(
    path.join(folder, 'professional/run.json'),
    JSON.stringify({ releaseTag: 'model-professional-1', model: 'professional' }),
  );
  return folder;
}

const flac = Buffer.from('fLaC audio').toString('base64');

interface Backends {
  /** Valkey, and the prefix of this API's keys; the tests' own unless given. */
  state?: { valkey: Valkey; prefix: string };
  /** Storage for finished renders; a fresh bucket unless given. */
  kept?: RenderStore;
  /** Runpod's answer to a status request, in place of `answers`. */
  status?: Endpoint['status'];
  /** The app's own Valkey is the renders', so shutting down closes it, as when deployed. */
  shared?: boolean;
  /** A poll lock's lease. */
  leaseMs?: number;
}

/** The API with a faked Runpod endpoint, answering each status request in turn. */
async function api(answers: EndpointJob[], backends: Backends = {}) {
  const runs: unknown[] = [];
  const cancelled: string[] = [];
  const endpoint: Endpoint = {
    url: 'https://runpod.test/e',
    at: () => endpoint,
    run: (input) => {
      runs.push(input);
      return Promise.resolve(`job-${String(runs.length)}`);
    },
    status:
      backends.status ?? (() => Promise.resolve(answers.length > 1 ? answers.shift() : answers[0])),
    health: () => Promise.resolve({ workers: { idle: 0, running: 0 } }),
    cancel: (id) => {
      cancelled.push(id);
      return Promise.resolve();
    },
  };
  const refused: string[] = [];
  const finished: string[] = [];
  const events = {
    started() {},
    cached() {},
    coldStart() {},
    finished(_voice: string, outcome: string) {
      finished.push(outcome);
    },
    refused(reason: string) {
      refused.push(reason);
    },
  };
  const state = backends.state ?? (await valkey());
  const jobs = new RenderJobs({
    endpoint,
    events,
    ...state,
    store: backends.kept ?? store(),
    ...(backends.leaseMs ? { leaseMs: backends.leaseMs } : {}),
  });
  const app = await createTestApp([
    [RENDER_JOBS, jobs],
    [MODELS_DIR, models()],
    ...(backends.shared ? [[VALKEY, state.valkey] as [symbol, unknown]] : []),
  ]);
  return { app, jobs, runs, cancelled, refused, finished };
}

let app: NestFastifyApplication | undefined;
afterEach(async () => {
  await app?.close();
});

const start = (target: NestFastifyApplication, melody = 'legato-phrase', voice = 'professional') =>
  target.inject({ method: 'POST', url: '/api/v1/renders', payload: { voice, melody } });

describe('model renders', () => {
  it('starts a render, reports a cold start, then serves the FLAC', async () => {
    const setup = await api([
      { status: 'IN_QUEUE' },
      {
        status: 'COMPLETED',
        output: { audioFlacBase64: flac, modelVersion: 'model-professional-1' },
      },
    ]);
    app = setup.app;
    const created = await start(app);

    expect(created.statusCode).toBe(202);
    const { job } = renderSchema.parse(created.json());
    expect(job?.status).toBe('queued');
    expect(setup.runs[0]).toMatchObject({ version: 1, voice: 'professional' });

    const cold = await app.inject({ url: `/api/v1/renders/${job?.id ?? ''}` });
    expect(renderJobSchema.parse(cold.json()).status).toBe('starting');
    expect(cold.headers['cache-control']).toBe('no-store');

    await new Promise((resolve) => setTimeout(resolve, LIMITS.pollMs));
    const done = renderJobSchema.parse(
      (await app.inject({ url: `/api/v1/renders/${job?.id ?? ''}` })).json(),
    );
    expect(done).toMatchObject({ status: 'completed', modelVersion: 'model-professional-1' });

    const audio = await app.inject({ url: `/api/v1/renders/${job?.id ?? ''}/audio` });
    expect(audio.statusCode).toBe(200);
    expect(audio.headers['content-type']).toBe('audio/flac');
    expect(audio.rawPayload.toString()).toBe('fLaC audio');
  });

  it('serves a kept render without a new job, after a restart too', async () => {
    const kept = store();
    const done = [{ status: 'COMPLETED' as const, output: { audioFlacBase64: flac } }];
    const setup = await api(done, { kept });
    app = setup.app;
    const first = renderSchema.parse((await start(app)).json());
    await app.inject({ url: `/api/v1/renders/${first.job?.id ?? ''}` });
    expect(renderSchema.parse((await start(app)).json()).job?.status).toBe('completed');
    await app.close();

    // A new API with a new Valkey: only storage remembers the render.
    const restarted = await api(done, { kept });
    app = restarted.app;
    const again = renderSchema.parse((await start(app)).json());
    expect(again.job?.status).toBe('completed');
    const audio = await app.inject({ url: `/api/v1/renders/${again.job?.id ?? ''}/audio` });
    expect(audio.rawPayload.toString()).toBe('fLaC audio');
    expect([...setup.runs, ...restarted.runs]).toHaveLength(1);
  });

  it('still renders while storage is down', async () => {
    const setup = await api([{ status: 'COMPLETED', output: { audioFlacBase64: flac } }], {
      kept: unreachableStore(),
    });
    app = setup.app;
    const { job } = renderSchema.parse((await start(app)).json());
    await app.inject({ url: `/api/v1/renders/${job?.id ?? ''}` });
    const audio = await app.inject({ url: `/api/v1/renders/${job?.id ?? ''}/audio` });

    expect(audio.statusCode).toBe(200);
    expect(audio.rawPayload.toString()).toBe('fLaC audio');
  });

  it('refuses with 503 while Valkey is down, saying why', async () => {
    const setup = await api([], { state: { valkey: unreachableValkey(), prefix: '' } });
    app = setup.app;
    const response = await start(app);

    expect(response.statusCode).toBe(503);
    expect(response.json<{ message: string }>().message).toContain('unavailable');
    expect((await app.inject({ url: '/api/v1/renders/any' })).statusCode).toBe(503);
    expect(setup.runs).toHaveLength(0);
  });

  it('cancels a job it cannot save, and lets it be asked for again', async () => {
    const state = await valkey();
    // As a full Valkey answers a write once the job has reached the endpoint.
    let full = true;
    const filling = new Proxy(state.valkey, {
      get: (target, property, receiver) =>
        property === 'set' && full
          ? () =>
              Promise.reject(new Error("OOM command not allowed when used memory > 'maxmemory'."))
          : (Reflect.get(target, property, receiver) as unknown),
    });
    const setup = await api([{ status: 'IN_QUEUE' }], {
      state: { valkey: filling, prefix: state.prefix },
    });
    app = setup.app;

    expect((await start(app)).statusCode).toBe(503);
    expect(setup.cancelled).toEqual(['job-1']);
    full = false;
    expect((await start(app)).statusCode).toBe(202);
    expect(setup.runs).toHaveLength(2);
  });

  // Shutting down waits 12 s for the answer that never comes.
  it(
    'lets another replica take over a render once the one following it stops',
    { timeout: 20_000 },
    async () => {
      const state = await valkey();
      // Runpod never answers the first replica, which shuts down, closing its Valkey.
      const first = await api([], {
        state,
        status: () => new Promise(() => undefined),
        shared: true,
        leaseMs: 300,
      });
      const { job } = renderSchema.parse((await start(first.app)).json());
      const url = `/api/v1/renders/${job?.id ?? ''}`;
      await first.app.inject({ url });
      await first.app.close();

      // Its lease lapses unrenewed, and another replica follows the render.
      await new Promise((resolve) => setTimeout(resolve, 400));
      const done = { status: 'COMPLETED' as const, output: { audioFlacBase64: flac } };
      const other = await api([done], {
        state: { valkey: (await valkey()).valkey, prefix: state.prefix },
      });
      app = other.app;
      expect(renderJobSchema.parse((await app.inject({ url })).json()).status).toBe('completed');
    },
  );

  it('keeps following a render for as long as Runpod takes to answer', async () => {
    const state = await valkey();
    let answer = (): void => undefined;
    const slow = () =>
      new Promise<EndpointJob>((resolve) => {
        answer = () => {
          resolve({ status: 'COMPLETED', output: { audioFlacBase64: flac } });
        };
      });
    const first = await api([], { state, status: slow, leaseMs: 300 });
    app = first.app;
    const { job } = renderSchema.parse((await start(app)).json());
    const url = `/api/v1/renders/${job?.id ?? ''}`;
    await app.inject({ url });

    // Well past one lease, the first replica still holds the job: no other asks Runpod about it.
    await new Promise((resolve) => setTimeout(resolve, 1000));
    let asked = 0;
    const other = await api([], {
      state,
      status: () => {
        asked += 1;
        return Promise.resolve({ status: 'IN_PROGRESS' });
      },
    });
    await other.app.inject({ url });
    expect(asked).toBe(0);
    await other.app.close();

    answer();
    await vi.waitFor(async () => {
      const saved = await state.valkey.get(`${state.prefix}job:${job?.id ?? ''}`);
      expect(JSON.parse(saved ?? '{}')).toMatchObject({ status: 'completed' });
    });
  });

  it('saves a render answered as its replica shuts down, counting no outage', async () => {
    const state = await valkey();
    let answer = (): void => undefined;
    const slow = () =>
      new Promise<EndpointJob>((resolve) => {
        answer = () => {
          resolve({ status: 'COMPLETED', output: { audioFlacBase64: flac } });
        };
      });
    const setup = await api([], { state, status: slow, shared: true });
    const { job } = renderSchema.parse((await start(setup.app)).json());
    await setup.app.inject({ url: `/api/v1/renders/${job?.id ?? ''}` });

    // Its Valkey closes with the app, after the answer that arrives as it shuts down.
    const closing = setup.app.close();
    answer();
    await closing;
    const check = (await valkey()).valkey;
    const saved = await check.get(`${state.prefix}job:${job?.id ?? ''}`);
    expect(JSON.parse(saved ?? '{}')).toMatchObject({ status: 'completed' });
    expect(setup.refused).toEqual([]);
  });

  it('drops the answer of a replica overtaken while it followed a render', async () => {
    const state = await valkey();
    let answer = (): void => undefined;
    const slow = () =>
      new Promise<EndpointJob>((resolve) => {
        answer = () => {
          resolve({ status: 'IN_PROGRESS' });
        };
      });
    const setup = await api([], { state, status: slow, leaseMs: 300 });
    app = setup.app;
    const { job } = renderSchema.parse((await start(app)).json());
    const id = job?.id ?? '';
    await app.inject({ url: `/api/v1/renders/${id}` });

    // Its lease lost, as if cut off from Valkey, and the job taken over by another replica.
    await state.valkey.set(`${state.prefix}poll:${id}`, 'another replica');
    answer();
    await new Promise((resolve) => setTimeout(resolve, 200));
    const saved = await state.valkey.get(`${state.prefix}job:${id}`);
    expect(JSON.parse(saved ?? '{}')).toMatchObject({ status: 'queued' });
    expect(await state.valkey.get(`${state.prefix}poll:${id}`)).toBe('another replica');
  });

  it('drops the answer of a replica overtaken and released while it was cut off', async () => {
    const state = await valkey();
    let answer = (): void => undefined;
    const slow = () =>
      new Promise<EndpointJob>((resolve) => {
        answer = () => {
          resolve({ status: 'COMPLETED', output: { audioFlacBase64: flac } });
        };
      });
    const setup = await api([], { state, status: slow, leaseMs: 300 });
    app = setup.app;
    const { job } = renderSchema.parse((await start(app)).json());
    const id = job?.id ?? '';
    await app.inject({ url: `/api/v1/renders/${id}` });

    // Meanwhile another replica took the lapsed lock, finished the render and let go.
    const key = `${state.prefix}job:${id}`;
    const stored = JSON.parse((await state.valkey.get(key)) ?? '{}') as Record<string, unknown>;
    await state.valkey.set(
      key,
      JSON.stringify({ ...stored, status: 'completed', polledAt: Date.now() }),
    );
    await state.valkey.del(`${state.prefix}poll:${id}`);
    answer();
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(JSON.parse((await state.valkey.get(key)) ?? '{}')).toMatchObject({
      status: 'completed',
    });
    // Finished and counted by the other replica, so not counted again here.
    expect(setup.finished).toEqual([]);
  });

  it('drops a failure of a replica overtaken while it followed a render', async () => {
    const state = await valkey();
    let answer = (): void => undefined;
    const slow = () =>
      new Promise<EndpointJob>((resolve) => {
        answer = () => {
          resolve({ status: 'FAILED', error: 'worker crashed' });
        };
      });
    const setup = await api([], { state, status: slow, leaseMs: 300 });
    app = setup.app;
    const { job } = renderSchema.parse((await start(app)).json());
    const id = job?.id ?? '';
    await app.inject({ url: `/api/v1/renders/${id}` });

    // Overtaken, unlike a completed render, a failure gives way to the replica following now.
    await state.valkey.set(`${state.prefix}poll:${id}`, 'another replica');
    answer();
    await new Promise((resolve) => setTimeout(resolve, 200));
    const saved = await state.valkey.get(`${state.prefix}job:${id}`);
    expect(JSON.parse(saved ?? '{}')).toMatchObject({ status: 'queued' });
    expect(setup.finished).toEqual([]);
  });

  it('keeps a completed render over a newer answer still under way', async () => {
    const state = await valkey();
    let answer = (): void => undefined;
    const slow = () =>
      new Promise<EndpointJob>((resolve) => {
        answer = () => {
          resolve({ status: 'COMPLETED', output: { audioFlacBase64: flac } });
        };
      });
    const setup = await api([], { state, status: slow, leaseMs: 300 });
    app = setup.app;
    const { job } = renderSchema.parse((await start(app)).json());
    const id = job?.id ?? '';
    await app.inject({ url: `/api/v1/renders/${id}` });

    // Meanwhile another replica took the lapsed lock, found the render running and let go.
    const key = `${state.prefix}job:${id}`;
    const stored = JSON.parse((await state.valkey.get(key)) ?? '{}') as Record<string, unknown>;
    await state.valkey.set(
      key,
      JSON.stringify({ ...stored, status: 'running', polledAt: Date.now() }),
    );
    await state.valkey.del(`${state.prefix}poll:${id}`);
    answer();
    await vi.waitFor(async () => {
      expect(JSON.parse((await state.valkey.get(key)) ?? '{}')).toMatchObject({
        status: 'completed',
      });
    });
    expect(setup.finished).toEqual(['completed']);
  });

  it('keeps a completed render over a failure another replica concluded', async () => {
    const state = await valkey();
    let answer = (): void => undefined;
    const slow = () =>
      new Promise<EndpointJob>((resolve) => {
        answer = () => {
          resolve({ status: 'COMPLETED', output: { audioFlacBase64: flac } });
        };
      });
    const setup = await api([], { state, status: slow, leaseMs: 300 });
    app = setup.app;
    const { job } = renderSchema.parse((await start(app)).json());
    const id = job?.id ?? '';
    await app.inject({ url: `/api/v1/renders/${id}` });

    // Meanwhile another replica gave the render up as lost, unable to reach Runpod.
    const key = `${state.prefix}job:${id}`;
    const stored = JSON.parse((await state.valkey.get(key)) ?? '{}') as Record<string, unknown>;
    await state.valkey.set(
      key,
      JSON.stringify({ ...stored, status: 'failed', polledAt: Date.now() }),
    );
    await state.valkey.del(`${state.prefix}poll:${id}`);
    answer();
    await vi.waitFor(async () => {
      expect(JSON.parse((await state.valkey.get(key)) ?? '{}')).toMatchObject({
        status: 'completed',
      });
    });
  });

  it('saves the answer of a replica whose lease lapsed with no one taking over', async () => {
    const state = await valkey();
    let answer = (): void => undefined;
    const slow = () =>
      new Promise<EndpointJob>((resolve) => {
        answer = () => {
          resolve({ status: 'COMPLETED', output: { audioFlacBase64: flac } });
        };
      });
    const setup = await api([], { state, status: slow, leaseMs: 300 });
    app = setup.app;
    const { job } = renderSchema.parse((await start(app)).json());
    const id = job?.id ?? '';
    await app.inject({ url: `/api/v1/renders/${id}` });

    // Its lease lapsed, as if Valkey stalled, and no other replica asked meanwhile.
    await state.valkey.del(`${state.prefix}poll:${id}`);
    answer();
    await vi.waitFor(async () => {
      const saved = await state.valkey.get(`${state.prefix}job:${id}`);
      expect(JSON.parse(saved ?? '{}')).toMatchObject({ status: 'completed' });
    });
    expect(setup.finished).toEqual(['completed']);
  });

  it('reports a failed render', async () => {
    app = (await api([{ status: 'FAILED', error: 'worker crashed' }])).app;
    const { job } = renderSchema.parse((await start(app)).json());
    const status = renderJobSchema.parse(
      (await app.inject({ url: `/api/v1/renders/${job?.id ?? ''}` })).json(),
    );

    expect(status).toMatchObject({ status: 'failed', error: 'The render failed.' });
    expect((await app.inject({ url: `/api/v1/renders/${job?.id ?? ''}/audio` })).statusCode).toBe(
      404,
    );
  });

  it('refuses with 429 when one client starts too many', async () => {
    app = (await api([{ status: 'IN_QUEUE' }])).app;
    const melodies = [
      'legato-phrase',
      'slide-showcase',
      'b-flat-major-scale',
      'f-major-arpeggio',
      'ode-to-joy',
      'twinkle-twinkle',
      'frere-jacques',
    ];
    const codes: number[] = [];
    for (const melody of melodies) codes.push((await start(app, melody)).statusCode);

    expect(codes.filter((code) => code === 429).length).toBeGreaterThan(0);
  });

  it('answers 200 with curves alone for a voice without a model', async () => {
    app = (await api([])).app;
    const response = await start(app, 'legato-phrase', 'cup');

    expect(response.statusCode).toBe(200);
    expect(renderSchema.parse(response.json()).job).toBeNull();
  });

  it('answers 404 for an unknown render', async () => {
    app = (await api([])).app;

    expect((await app.inject({ url: '/api/v1/renders/unknown' })).statusCode).toBe(404);
    expect((await app.inject({ url: '/api/v1/renders/unknown/audio' })).statusCode).toBe(404);
  });

  it('lists the deployed model version with each voice', async () => {
    app = (await api([])).app;
    const { voices } = (await app.inject({ url: '/api/v1/voices' })).json<{
      voices: { id: string; modelVersion: string | null }[];
    }>();

    expect(voices.find(({ id }) => id === 'professional')?.modelVersion).toBe(
      'model-professional-1',
    );
    expect(voices.find(({ id }) => id === 'open')?.modelVersion).toBeNull();
  });
});
