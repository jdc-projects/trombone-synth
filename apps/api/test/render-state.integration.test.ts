import type { InferenceRequest } from '@trombone-synth/contracts';
import type { Valkey } from 'iovalkey';
import { describe, expect, it, vi } from 'vitest';

import type { Endpoint, EndpointHealth, EndpointJob } from '../src/renders/endpoint.client.ts';
import {
  LIMITS,
  RenderJobs,
  type RenderEvents,
  type RenderJobsOptions,
} from '../src/renders/render-jobs.ts';
import type { RenderStore } from '../src/renders/render-store.ts';
import { store, unreachableStore, unreachableValkey, valkey } from './support/backends.ts';

const input = (f0 = 220): InferenceRequest => ({
  version: 1,
  voice: 'professional',
  f0Hz: [f0, f0],
  loudnessDb: [-30, -30],
});

const flac = Buffer.from('fLaC audio').toString('base64');
const ignore = () => undefined;
const quiet: RenderEvents = {
  started: ignore,
  cached: ignore,
  coldStart: ignore,
  finished: ignore,
  refused: ignore,
};

interface Setup {
  answers?: (EndpointJob | undefined | Error)[];
  health?: EndpointHealth;
  /** Storage to keep renders in; a fresh bucket unless given, or none if null. */
  store?: RenderStore | null;
  /** Another API replica's Valkey, to share its state. */
  shared?: { valkey: Valkey; prefix: string };
}

/** Jobs on a fake endpoint, against the tests' Valkey and RustFS, with a clock the test moves. */
async function setup(options: Setup = {}) {
  let now = Date.parse('2026-11-30T10:00:00Z');
  const answers = [
    ...(options.answers ?? [{ status: 'COMPLETED', output: { audioFlacBase64: flac } }]),
  ];
  const calls = { run: 0, status: 0, cancel: 0 };
  const events: string[] = [];
  const endpoint: Endpoint = {
    url: 'https://runpod.test/e',
    at: () => endpoint,
    run: () => {
      calls.run += 1;
      return Promise.resolve(`job-${String(calls.run)}`);
    },
    status: () => {
      calls.status += 1;
      const answer = answers.length > 1 ? answers.shift() : answers[0];
      return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
    },
    health: () => Promise.resolve(options.health ?? { workers: { idle: 1 } }),
    cancel: () => {
      calls.cancel += 1;
      return Promise.resolve();
    },
  };
  const record: RenderEvents = {
    started: () => events.push('started'),
    cached: () => events.push('cached'),
    coldStart: () => events.push('cold'),
    finished: (_, outcome) => events.push(outcome),
    refused: (reason) => events.push(`refused ${reason}`),
  };
  const state = options.shared ?? (await valkey());
  const kept = options.store === undefined ? store() : options.store;
  const replica = (overrides: Partial<RenderJobsOptions> = {}) =>
    new RenderJobs({
      endpoint,
      events: record,
      ...state,
      ...(kept ? { store: kept } : {}),
      now: () => now,
      ...overrides,
    });
  return {
    jobs: replica(),
    replica,
    state,
    store: kept,
    calls,
    events,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

/** Jobs on an endpoint whose status answer waits until `answer` is called. */
async function waitingOnRunpod() {
  let answer: ((job: EndpointJob) => void) | undefined;
  const endpoint: Endpoint = {
    url: 'https://runpod.test/e',
    at: () => endpoint,
    run: () => Promise.resolve('job-1'),
    status: () =>
      new Promise((resolve) => {
        answer = resolve;
      }),
    health: () => Promise.resolve({ workers: { idle: 1 } }),
    cancel: () => Promise.resolve(),
  };
  return {
    jobs: new RenderJobs({ endpoint, events: quiet, ...(await valkey()) }),
    /** Answers the status request, once Runpod has been asked. */
    answer: async () => {
      await vi.waitFor(() => {
        expect(answer).toBeDefined();
      });
      answer?.({ status: 'COMPLETED', output: { audioFlacBase64: flac } });
    },
  };
}

describe('RenderJobs', () => {
  it('renders on the endpoint and keeps the audio in storage', async () => {
    const { jobs, events, advance } = await setup();
    const job = await jobs.start(input(), 'v1', 'client');
    advance(2000);
    const done = await jobs.status(job.id);

    expect(done).toMatchObject({ status: 'completed', modelVersion: 'v1', elapsedSeconds: 2 });
    expect((await jobs.audio(job.id))?.toString()).toBe('fLaC audio');
    expect(events).toEqual(['started', 'completed']);
  });

  it('serves a kept render without calling the endpoint', async () => {
    const { jobs, calls, events } = await setup();
    const first = await jobs.start(input(), 'v1', 'a');
    await jobs.status(first.id);
    const again = await jobs.start(input(), 'v1', 'b');

    expect(again.status).toBe('completed');
    expect((await jobs.audio(again.id))?.toString()).toBe('fLaC audio');
    expect(calls.run).toBe(1);
    expect(events.at(-1)).toBe('cached');
  });

  it('keeps one record of a kept render, however often it is asked for', async () => {
    const { jobs, state } = await setup();
    await jobs.status((await jobs.start(input(), 'v1', 'a')).id);
    const before = await state.valkey.keys(`${state.prefix}*`);
    const asked = await Promise.all(
      Array.from({ length: 20 }, (_, n) => jobs.start(input(), 'v1', `client-${String(n)}`)),
    );

    expect(new Set(asked.map(({ id }) => id)).size).toBe(1);
    expect((await state.valkey.keys(`${state.prefix}*`)).length).toBe(before.length + 1);
  });

  it('serves a kept render after a restart that lost every job, until the model changes', async () => {
    const { jobs, replica, calls, store: kept } = await setup();
    await jobs.status((await jobs.start(input(), 'v1', 'a')).id);

    // A new replica with an empty Valkey: nothing of the first render is left but storage.
    const restarted = replica({ ...(await valkey()), ...(kept ? { store: kept } : {}) });
    const again = await restarted.start(input(), 'v1', 'a');
    expect(again).toMatchObject({ status: 'completed', modelVersion: 'v1' });
    expect((await restarted.audio(again.id))?.toString()).toBe('fLaC audio');
    expect(calls.run).toBe(1);

    expect((await restarted.start(input(), 'v2', 'a')).status).toBe('queued');
    expect(calls.run).toBe(2);
  });

  it('renders again on a new worker image, though the model is the same', async () => {
    const { jobs, replica, calls } = await setup();
    await jobs.status((await jobs.start(input(), 'v1', 'a')).id);
    const rebuilt = replica({ renderer: 'worker@sha256:new' });

    expect((await rebuilt.start(input(), 'v1', 'a')).status).toBe('queued');
    expect(calls.run).toBe(2);
  });

  it('renders each variant apart, even were two to share a release', async () => {
    const { jobs, calls } = await setup();
    await jobs.status((await jobs.start(input(), 'v1', 'a')).id);

    expect((await jobs.start({ ...input(), variant: 'larger' }, 'v1', 'a')).status).toBe('queued');
    expect(calls.run).toBe(2);
  });

  it('still renders when storage is down, holding the audio a while instead', async () => {
    const { jobs, calls, advance } = await setup({ store: unreachableStore() });
    const job = await jobs.start(input(), 'v1', 'a');

    expect(await jobs.status(job.id)).toMatchObject({ status: 'completed' });
    expect((await jobs.audio(job.id))?.toString()).toBe('fLaC audio');
    expect((await jobs.start(input(), 'v1', 'b')).id).toBe(job.id);
    expect(calls.run).toBe(1);

    advance(LIMITS.keepMs + 1);
    expect(await jobs.status(job.id)).toBeUndefined();
  });

  it('refuses every render while Valkey is down, which holds the limits', async () => {
    const { jobs, calls, events } = await setup({
      shared: { valkey: unreachableValkey(), prefix: '' },
    });

    await expect(jobs.start(input(), 'v1', 'a')).rejects.toMatchObject({ reason: 'unavailable' });
    await expect(jobs.status('any')).rejects.toMatchObject({ reason: 'unavailable' });
    expect(calls.run).toBe(0);
    expect(events).toContain('refused unavailable');
  });

  it('renders again for another model version', async () => {
    const { jobs, calls } = await setup();
    await jobs.status((await jobs.start(input(), 'v1', 'a')).id);
    await jobs.start(input(), 'v2', 'a');

    expect(calls.run).toBe(2);
  });

  it('says a worker is starting cold while none is ready', async () => {
    const { jobs, events } = await setup({
      answers: [{ status: 'IN_QUEUE' }],
      health: { workers: { idle: 0, running: 0, initializing: 1 } },
    });
    const job = await jobs.start(input(), 'v1', 'client');

    expect((await jobs.status(job.id))?.status).toBe('starting');
    expect(events).toContain('cold');
  });

  it('says a render is queued while a worker is busy, then running', async () => {
    const { jobs, advance } = await setup({
      answers: [{ status: 'IN_QUEUE' }, { status: 'IN_PROGRESS' }],
      health: { workers: { running: 1 } },
    });
    const job = await jobs.start(input(), 'v1', 'client');

    expect((await jobs.status(job.id))?.status).toBe('queued');
    advance(LIMITS.pollMs);
    expect((await jobs.status(job.id))?.status).toBe('running');
  });

  it('answers others at once while one request waits on Runpod', async () => {
    const { jobs, answer } = await waitingOnRunpod();
    const job = await jobs.start(input(), 'v1', 'client');
    const asking = jobs.status(job.id);
    expect((await jobs.status(job.id))?.status).toBe('queued');
    await answer();
    expect((await asking)?.status).toBe('completed');
  });

  it('stops waiting on a slow answer, which a later request then sees', async () => {
    const { jobs, answer } = await waitingOnRunpod();
    const job = await jobs.start(input(), 'v1', 'client');

    expect((await jobs.status(job.id))?.status).toBe('queued');
    await answer();
    await vi.waitFor(async () => {
      expect((await jobs.status(job.id))?.status).toBe('completed');
    });
  });

  it('asks Runpod at most once a second', async () => {
    const { jobs, calls } = await setup({ answers: [{ status: 'IN_PROGRESS' }] });
    const job = await jobs.start(input(), 'v1', 'client');
    await jobs.status(job.id);
    await jobs.status(job.id);

    expect(calls.status).toBe(1);
  });

  it('keeps waiting through a passing failure to ask', async () => {
    const { jobs, advance } = await setup({
      answers: [
        new Error('socket hang up'),
        { status: 'COMPLETED', output: { audioFlacBase64: flac } },
      ],
    });
    const job = await jobs.start(input(), 'v1', 'client');

    expect((await jobs.status(job.id))?.status).toBe('queued');
    advance(LIMITS.pollMs);
    expect((await jobs.status(job.id))?.status).toBe('completed');
  });

  it.each([
    ['fails', { status: 'FAILED', error: 'out of memory' }, 'The render failed.'],
    ['times out', { status: 'TIMED_OUT' }, 'The render failed.'],
    ['is cancelled', { status: 'CANCELLED' }, 'The render failed.'],
    ['returns an error', { status: 'COMPLETED', output: { error: 'No model' } }, 'No model'],
    ['is lost', undefined, 'The render was lost.'],
  ] as [string, EndpointJob | undefined, string][])(
    'reports a render that %s',
    async (_, answer, error) => {
      const { jobs, events } = await setup({ answers: [answer] });
      const job = await jobs.start(input(), 'v1', 'client');

      expect(await jobs.status(job.id)).toMatchObject({ status: 'failed', error });
      expect(await jobs.audio(job.id)).toBeUndefined();
      expect(events.at(-1)).toBe('failed');
    },
  );

  it('starts a failed render afresh when asked again', async () => {
    const { jobs, calls } = await setup({
      answers: [{ status: 'FAILED' }, { status: 'COMPLETED', output: { audioFlacBase64: flac } }],
    });
    const failed = await jobs.start(input(), 'v1', 'a');
    await jobs.status(failed.id);
    const again = await jobs.start(input(), 'v1', 'a');

    expect(again.id).not.toBe(failed.id);
    expect(calls.run).toBe(2);
  });

  it('cancels a render no worker picks up in time', async () => {
    const { jobs, calls, advance } = await setup({ answers: [{ status: 'IN_QUEUE' }] });
    const job = await jobs.start(input(), 'v1', 'client');
    advance(LIMITS.queuedMs + 1);

    expect(await jobs.status(job.id)).toMatchObject({ status: 'failed' });
    expect(calls.cancel).toBe(1);
  });

  it('limits how often one client starts renders', async () => {
    const { jobs, events, advance } = await setup();
    for (let f0 = 0; f0 < LIMITS.perClientPerMinute; f0 += 1)
      await jobs.start(input(100 + f0), 'v1', 'a');

    await expect(jobs.start(input(999), 'v1', 'a')).rejects.toMatchObject({ reason: 'rate' });
    expect(events.at(-1)).toBe('refused rate');
    await expect(jobs.start(input(999), 'v1', 'b')).resolves.toBeDefined();
    advance(60_000);
    await expect(jobs.start(input(998), 'v1', 'a')).resolves.toBeDefined();
  });

  it('does not limit the app’s own renders', async () => {
    const { jobs } = await setup({ store: null });
    for (let f0 = 0; f0 <= LIMITS.perClientPerMinute; f0 += 1) {
      await expect(jobs.start(input(100 + f0), 'v1', null)).resolves.toBeDefined();
    }
  });

  it('forgets old jobs', async () => {
    const { jobs, advance } = await setup({ answers: [{ status: 'IN_PROGRESS' }] });
    const job = await jobs.start(input(), 'v1', 'client');
    advance(LIMITS.keepMs + 1);

    expect(await jobs.status(job.id)).toBeUndefined();
  });

  it('shares a render already under way instead of starting it twice', async () => {
    const { jobs, calls } = await setup({ answers: [{ status: 'IN_PROGRESS' }] });
    const first = await jobs.start(input(), 'v1', 'a');
    const second = await jobs.start(input(), 'v1', 'b');

    expect(second.id).toBe(first.id);
    expect(calls.run).toBe(1);
  });

  it('starts a render once however many ask for it at the same moment', async () => {
    const { jobs, calls } = await setup({ answers: [{ status: 'IN_PROGRESS' }] });
    const asked = await Promise.all(
      Array.from({ length: 20 }, () => jobs.start(input(), 'v1', 'a')),
    );

    expect(calls.run).toBe(1);
    expect(new Set(asked.map(({ id }) => id)).size).toBe(1);
  });

  it('holds concurrent distinct renders from one client to the limit', async () => {
    const { jobs, calls } = await setup({ answers: [{ status: 'IN_PROGRESS' }] });
    const asked = await Promise.allSettled(
      Array.from({ length: 20 }, (_, f0) => jobs.start(input(100 + f0), 'v1', 'a')),
    );

    expect(calls.run).toBe(LIMITS.perClientPerMinute);
    expect(asked.filter(({ status }) => status === 'rejected')).toHaveLength(
      20 - LIMITS.perClientPerMinute,
    );
  });

  it('gives back the allowance of a render the endpoint refused', async () => {
    const endpoint: Endpoint = {
      url: 'https://runpod.test/e',
      at: () => endpoint,
      run: () => Promise.reject(new Error('401')),
      status: () => Promise.resolve(undefined),
      health: () => Promise.resolve({ workers: {} }),
      cancel: () => Promise.resolve(),
    };
    const refusing = new RenderJobs({
      endpoint,
      events: quiet,
      ...(await valkey()),
    });
    for (let attempt = 0; attempt < LIMITS.perClientPerMinute + 2; attempt += 1) {
      await expect(refusing.start(input(), 'v1', 'a')).rejects.toThrow('401');
    }
  });

  it('keeps the SDK’s traceback off the page but shows the handler’s own refusal', async () => {
    const traceback = JSON.stringify({ error_type: 'RuntimeError', error_traceback: 'Traceback' });
    const crashed = await setup({ answers: [{ status: 'FAILED', error: traceback }] });
    const job = await crashed.jobs.start(input(), 'v1', 'client');
    expect((await crashed.jobs.status(job.id))?.error).toBe('The render failed.');

    const refused = await setup({
      answers: [{ status: 'COMPLETED', output: { error: 'No model is loaded for the cup voice' } }],
    });
    const other = await refused.jobs.start(input(), 'v1', 'client');
    expect((await refused.jobs.status(other.id))?.error).toBe(
      'No model is loaded for the cup voice',
    );
  });

  it('gives up on a render it cannot follow past any render’s length', async () => {
    const { jobs, advance } = await setup({ answers: [new Error('401')] });
    const job = await jobs.start(input(), 'v1', 'client');
    expect((await jobs.status(job.id))?.status).toBe('queued');
    advance(LIMITS.lostMs + 1);

    expect(await jobs.status(job.id)).toMatchObject({
      status: 'failed',
      error: 'The render could not be followed.',
    });
  });
});

describe('RenderJobs on two replicas', () => {
  it('holds one client to the rate limit across both', async () => {
    const { jobs: first, replica, calls } = await setup({ answers: [{ status: 'IN_PROGRESS' }] });
    const second = replica();
    const asked = await Promise.allSettled(
      Array.from({ length: 20 }, (_, f0) =>
        (f0 % 2 ? first : second).start(input(100 + f0), 'v1', 'a'),
      ),
    );

    expect(calls.run).toBe(LIMITS.perClientPerMinute);
    expect(asked.filter(({ status }) => status === 'fulfilled')).toHaveLength(
      LIMITS.perClientPerMinute,
    );
  });

  it('starts a render once when both are asked for it, and either answers for it', async () => {
    const { jobs: first, replica, calls } = await setup();
    const second = replica();
    const [one, other] = await Promise.all([
      first.start(input(), 'v1', 'a'),
      second.start(input(), 'v1', 'b'),
    ]);

    expect(other.id).toBe(one.id);
    expect(calls.run).toBe(1);
    expect(await second.status(one.id)).toMatchObject({ status: 'completed' });
    expect(await first.status(one.id)).toMatchObject({ status: 'completed' });
    expect((await first.audio(one.id))?.toString()).toBe('fLaC audio');
  });
});

describe('RenderJobs across a deploy to another endpoint', () => {
  /** Endpoints by URL, each answering `status` and noting what it is asked. */
  function endpoints(status: EndpointJob['status']) {
    const asked: string[] = [];
    const at = (url: string): Endpoint => ({
      url,
      at,
      run: () => {
        asked.push(`${url} run`);
        return Promise.resolve('job-1');
      },
      status: () => {
        asked.push(`${url} status`);
        return Promise.resolve({ status, output: { audioFlacBase64: flac } });
      },
      health: () => {
        asked.push(`${url} health`);
        return Promise.resolve({ workers: { idle: url === 'old' ? 0 : 1 } });
      },
      cancel: () => {
        asked.push(`${url} cancel`);
        return Promise.resolve();
      },
    });
    return { at, asked };
  }

  it('follows a render on the endpoint that took it', async () => {
    const { at, asked } = endpoints('COMPLETED');
    const { replica } = await setup();
    const job = await replica({ endpoint: at('old') }).start(input(), 'v1', 'a');
    const moved = replica({ endpoint: at('new') });

    expect((await moved.status(job.id))?.status).toBe('completed');
    expect(asked).toEqual(['old run', 'old status']);
    expect((await moved.audio(job.id))?.toString()).toBe('fLaC audio');
  });

  it('asks the health of that endpoint, and cancels there', async () => {
    const { at, asked } = endpoints('IN_QUEUE');
    const { replica, advance } = await setup();
    const job = await replica({ endpoint: at('old') }).start(input(), 'v1', 'a');
    const moved = replica({ endpoint: at('new') });

    expect((await moved.status(job.id))?.status).toBe('starting');
    advance(LIMITS.queuedMs + 1);
    expect((await moved.status(job.id))?.status).toBe('failed');
    expect(asked).toEqual(['old run', 'old status', 'old health', 'old status', 'old cancel']);
  });

  it('follows a job saved before its endpoint was recorded on its own', async () => {
    const { at, asked } = endpoints('COMPLETED');
    const { replica, state } = await setup();
    const jobs = replica({ endpoint: at('own') });
    const job = await jobs.start(input(), 'v1', 'a');
    const key = `${state.prefix}job:${job.id}`;
    const { endpointUrl, ...before } = JSON.parse((await state.valkey.get(key)) ?? '') as Record<
      string,
      unknown
    >;
    expect(endpointUrl).toBe('own');
    await state.valkey.set(key, JSON.stringify(before));

    expect((await jobs.status(job.id))?.status).toBe('completed');
    expect(asked).toEqual(['own run', 'own status']);
  });
});
