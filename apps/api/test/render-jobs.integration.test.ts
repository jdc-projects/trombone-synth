import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { renderJobSchema, renderSchema } from '@trombone-synth/contracts';
import type { Valkey } from 'iovalkey';
import { afterEach, describe, expect, it } from 'vitest';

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
  /** The app's own Valkey is the renders', so shutting down closes it, as when deployed. */
  shared?: boolean;
  /** Runpod's answer to a status request, in place of `answers`. */
  status?: Endpoint['status'];
}

/** The API with a faked Runpod endpoint, answering each status request in turn. */
async function api(answers: EndpointJob[], backends: Backends = {}) {
  const runs: unknown[] = [];
  const cancelled: string[] = [];
  const endpoint: Endpoint = {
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
  const events = { started() {}, cached() {}, coldStart() {}, finished() {}, refused() {} };
  const state = backends.state ?? (await valkey());
  const jobs = new RenderJobs({ endpoint, events, ...state, store: backends.kept ?? store() });
  const app = await createTestApp([
    [RENDER_JOBS, jobs],
    [MODELS_DIR, models()],
    ...(backends.shared ? [[VALKEY, state.valkey] as [symbol, unknown]] : []),
  ]);
  return { app, jobs, runs, cancelled };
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

  it('finishes following a render before it shuts down', { timeout: 15_000 }, async () => {
    const state = await valkey();
    const kept = store();
    // Storage slower than a status request waits, so the render is still being kept at shutdown.
    const slow: RenderStore = {
      ...kept,
      put: async (...args) => {
        await new Promise((resolve) => setTimeout(resolve, LIMITS.answerMs + 1000));
        return kept.put(...args);
      },
    };
    const done = { status: 'COMPLETED' as const, output: { audioFlacBase64: flac } };
    const setup = await api([done], { state, kept: slow, shared: true });
    app = setup.app;
    const { job } = renderSchema.parse((await start(app)).json());
    const url = `/api/v1/renders/${job?.id ?? ''}`;
    expect(renderJobSchema.parse((await app.inject({ url })).json()).status).not.toBe('completed');
    await app.close();

    // Another replica, on the same Valkey and storage, finds the render finished.
    const other = await api([{ status: 'IN_PROGRESS' }], {
      state: { valkey: (await valkey()).valkey, prefix: state.prefix },
      kept,
    });
    app = other.app;
    expect(renderJobSchema.parse((await app.inject({ url })).json()).status).toBe('completed');
  });

  it('lets go of a render it cannot finish following before it shuts down', async () => {
    const state = await valkey();
    // Runpod does not answer this replica until the test is over.
    let answer = (): void => undefined;
    const status = () =>
      new Promise<EndpointJob>((resolve) => {
        answer = () => {
          resolve({ status: 'IN_PROGRESS' });
        };
      });
    const setup = await api([], { state, status });
    app = setup.app;
    const { job } = renderSchema.parse((await start(app)).json());
    const url = `/api/v1/renders/${job?.id ?? ''}`;
    await app.inject({ url });
    await setup.jobs.settle(100);

    // Another replica follows the render at once, not once the first one's lock expires.
    const done = { status: 'COMPLETED' as const, output: { audioFlacBase64: flac } };
    const other = await api([done], {
      state: { valkey: (await valkey()).valkey, prefix: state.prefix },
    });
    await new Promise((resolve) => setTimeout(resolve, LIMITS.pollMs));
    expect(renderJobSchema.parse((await other.app.inject({ url })).json()).status).toBe(
      'completed',
    );
    await other.app.close();
    answer();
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
