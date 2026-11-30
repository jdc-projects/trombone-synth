import type { InferenceRequest } from '@trombone-synth/contracts';
import { describe, expect, it, vi } from 'vitest';

import type { Endpoint, EndpointHealth, EndpointJob } from './endpoint.client.ts';
import { LIMITS, RenderJobs, type RenderEvents } from './render-jobs.ts';

const input = (f0 = 220): InferenceRequest => ({
  version: 1,
  voice: 'professional',
  f0Hz: [f0, f0],
  loudnessDb: [-30, -30],
});

const flac = Buffer.from('fLaC audio').toString('base64');

function setup(
  options: {
    answers?: (EndpointJob | undefined | Error)[];
    health?: EndpointHealth;
  } = {},
) {
  let now = Date.parse('2026-11-30T10:00:00Z');
  const answers = [
    ...(options.answers ?? [{ status: 'COMPLETED', output: { audioFlacBase64: flac } }]),
  ];
  const calls = { run: 0, status: 0, cancel: 0 };
  const events: string[] = [];
  const endpoint: Endpoint = {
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
  const jobs = new RenderJobs(endpoint, record, () => now);
  return {
    jobs,
    calls,
    events,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

/** Jobs on an endpoint whose status answer waits until `answer` is called. */
function waitingOnRunpod() {
  let answer: (job: EndpointJob) => void = () => undefined;
  const endpoint: Endpoint = {
    run: () => Promise.resolve('job-1'),
    status: () =>
      new Promise((resolve) => {
        answer = resolve;
      }),
    health: () => Promise.resolve({ workers: { idle: 1 } }),
    cancel: () => Promise.resolve(),
  };
  const ignore = () => undefined;
  const events = {
    started: ignore,
    cached: ignore,
    coldStart: ignore,
    finished: ignore,
    refused: ignore,
  };
  return {
    jobs: new RenderJobs(endpoint, events),
    answer: () => {
      answer({ status: 'COMPLETED', output: { audioFlacBase64: flac } });
    },
  };
}

describe('RenderJobs', () => {
  it('renders on the endpoint and keeps the audio', async () => {
    const { jobs, events, advance } = setup();
    const job = await jobs.start(input(), 'v1', 'client');
    advance(2000);
    const done = await jobs.status(job.id);

    expect(done).toMatchObject({ status: 'completed', modelVersion: 'v1', elapsedSeconds: 2 });
    expect(jobs.audio(job.id)?.toString()).toBe('fLaC audio');
    expect(events).toEqual(['started', 'completed']);
  });

  it('serves a repeat from the finished job without calling the endpoint', async () => {
    const { jobs, calls, events } = setup();
    const first = await jobs.start(input(), 'v1', 'a');
    await jobs.status(first.id);
    const again = await jobs.start(input(), 'v1', 'b');
    expect(again.id).toBe(first.id);

    expect(again.status).toBe('completed');
    expect(jobs.audio(again.id)?.toString()).toBe('fLaC audio');
    expect(calls.run).toBe(1);
    expect(events.at(-1)).toBe('cached');
  });

  it('renders again for another model version', async () => {
    const { jobs, calls } = setup();
    await jobs.status((await jobs.start(input(), 'v1', 'a')).id);
    await jobs.start(input(), 'v2', 'a');

    expect(calls.run).toBe(2);
  });

  it('says a worker is starting cold while none is ready', async () => {
    const { jobs, events } = setup({
      answers: [{ status: 'IN_QUEUE' }],
      health: { workers: { idle: 0, running: 0, initializing: 1 } },
    });
    const job = await jobs.start(input(), 'v1', 'client');

    expect((await jobs.status(job.id))?.status).toBe('starting');
    expect(events).toContain('cold');
  });

  it('says a render is queued while a worker is busy, then running', async () => {
    const { jobs, advance } = setup({
      answers: [{ status: 'IN_QUEUE' }, { status: 'IN_PROGRESS' }],
      health: { workers: { running: 1 } },
    });
    const job = await jobs.start(input(), 'v1', 'client');

    expect((await jobs.status(job.id))?.status).toBe('queued');
    advance(LIMITS.pollMs);
    expect((await jobs.status(job.id))?.status).toBe('running');
  });

  it('answers others at once while one request waits on Runpod', async () => {
    const { jobs, answer } = waitingOnRunpod();
    const job = await jobs.start(input(), 'v1', 'client');
    const asking = jobs.status(job.id);
    expect((await jobs.status(job.id))?.status).toBe('queued');
    answer();
    expect((await asking)?.status).toBe('completed');
  });

  it('stops waiting on a slow answer, which a later request then sees', async () => {
    vi.useFakeTimers();
    try {
      const { jobs, answer } = waitingOnRunpod();
      const job = await jobs.start(input(), 'v1', 'client');
      const asking = jobs.status(job.id);
      await vi.advanceTimersByTimeAsync(LIMITS.answerMs);
      expect((await asking)?.status).toBe('queued');
      answer();
      await vi.advanceTimersByTimeAsync(0);
      expect((await jobs.status(job.id))?.status).toBe('completed');
    } finally {
      vi.useRealTimers();
    }
  });

  it('asks Runpod at most once a second', async () => {
    const { jobs, calls } = setup({ answers: [{ status: 'IN_PROGRESS' }] });
    const job = await jobs.start(input(), 'v1', 'client');
    await jobs.status(job.id);
    await jobs.status(job.id);

    expect(calls.status).toBe(1);
  });

  it('keeps waiting through a passing failure to ask', async () => {
    const { jobs, advance } = setup({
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
      const { jobs, events } = setup({ answers: [answer] });
      const job = await jobs.start(input(), 'v1', 'client');

      expect(await jobs.status(job.id)).toMatchObject({ status: 'failed', error });
      expect(jobs.audio(job.id)).toBeUndefined();
      expect(events.at(-1)).toBe('failed');
    },
  );

  it('cancels a render no worker picks up in time', async () => {
    const { jobs, calls, advance } = setup({ answers: [{ status: 'IN_QUEUE' }] });
    const job = await jobs.start(input(), 'v1', 'client');
    advance(LIMITS.queuedMs + 1);

    expect(await jobs.status(job.id)).toMatchObject({ status: 'failed' });
    expect(calls.cancel).toBe(1);
  });

  it('limits how often one client starts renders', async () => {
    const { jobs, events, advance } = setup();
    for (let f0 = 0; f0 < LIMITS.perClientPerMinute; f0 += 1)
      await jobs.start(input(100 + f0), 'v1', 'a');

    await expect(jobs.start(input(999), 'v1', 'a')).rejects.toMatchObject({ reason: 'rate' });
    expect(events.at(-1)).toBe('refused rate');
    await expect(jobs.start(input(999), 'v1', 'b')).resolves.toBeDefined();
    advance(60_000);
    await expect(jobs.start(input(998), 'v1', 'a')).resolves.toBeDefined();
  });

  it('stops for the day at the daily cap', async () => {
    const { jobs, advance } = setup();
    for (let f0 = 0; f0 < LIMITS.perDay; f0 += 1)
      await jobs.start(input(100 + f0), 'v1', `client-${String(f0)}`);

    await expect(jobs.start(input(9999), 'v1', 'new')).rejects.toMatchObject({ reason: 'daily' });
    advance(24 * 3_600_000);
    await expect(jobs.start(input(9999), 'v1', 'new')).resolves.toBeDefined();
  });

  it('forgets old jobs', async () => {
    const { jobs, advance } = setup();
    const job = await jobs.start(input(), 'v1', 'client');
    advance(LIMITS.keepMs + 1);
    await jobs.start(input(300), 'v1', 'client');

    expect(await jobs.status(job.id)).toBeUndefined();
  });

  it('drops the oldest audio when the cache is full', async () => {
    const big = Buffer.alloc(LIMITS.cacheBytes / 2 + 1).toString('base64');
    const { jobs, calls } = setup({
      answers: [{ status: 'COMPLETED', output: { audioFlacBase64: big } }],
    });
    await jobs.status((await jobs.start(input(1), 'v1', 'client')).id);
    await jobs.status((await jobs.start(input(2), 'v1', 'client')).id);
    await jobs.start(input(1), 'v1', 'client');

    expect(calls.run).toBe(3);
  });

  it('shares a render already under way instead of starting it twice', async () => {
    const { jobs, calls } = setup({ answers: [{ status: 'IN_PROGRESS' }] });
    const first = await jobs.start(input(), 'v1', 'a');
    const second = await jobs.start(input(), 'v1', 'b');

    expect(second.id).toBe(first.id);
    expect(calls.run).toBe(1);
  });

  it('starts a render once however many ask for it at the same moment', async () => {
    const { jobs, calls } = setup({ answers: [{ status: 'IN_PROGRESS' }] });
    const asked = await Promise.all(
      Array.from({ length: 20 }, () => jobs.start(input(), 'v1', 'a')),
    );

    expect(calls.run).toBe(1);
    expect(new Set(asked.map(({ id }) => id)).size).toBe(1);
  });

  it('holds concurrent distinct renders from one client to the limit', async () => {
    const { jobs, calls } = setup({ answers: [{ status: 'IN_PROGRESS' }] });
    const asked = await Promise.allSettled(
      Array.from({ length: 20 }, (_, f0) => jobs.start(input(100 + f0), 'v1', 'a')),
    );

    expect(calls.run).toBe(LIMITS.perClientPerMinute);
    expect(asked.filter(({ status }) => status === 'rejected')).toHaveLength(
      20 - LIMITS.perClientPerMinute,
    );
  });

  it('gives back the allowance of a render the endpoint refused', async () => {
    const refusing = new RenderJobs(
      {
        run: () => Promise.reject(new Error('401')),
        status: () => Promise.resolve(undefined),
        health: () => Promise.resolve({ workers: {} }),
        cancel: () => Promise.resolve(),
      },
      { started() {}, cached() {}, coldStart() {}, finished() {}, refused() {} },
    );
    for (let attempt = 0; attempt < LIMITS.perClientPerMinute + 2; attempt += 1) {
      await expect(refusing.start(input(), 'v1', 'a')).rejects.toThrow('401');
    }
  });

  it('keeps the SDK’s traceback off the page but shows the handler’s own refusal', async () => {
    const traceback = JSON.stringify({ error_type: 'RuntimeError', error_traceback: 'Traceback' });
    const crashed = setup({ answers: [{ status: 'FAILED', error: traceback }] });
    const job = await crashed.jobs.start(input(), 'v1', 'client');
    expect((await crashed.jobs.status(job.id))?.error).toBe('The render failed.');

    const refused = setup({
      answers: [{ status: 'COMPLETED', output: { error: 'No model is loaded for the cup voice' } }],
    });
    const other = await refused.jobs.start(input(), 'v1', 'client');
    expect((await refused.jobs.status(other.id))?.error).toBe(
      'No model is loaded for the cup voice',
    );
  });

  it('gives up on a render it cannot follow past any render’s length', async () => {
    const { jobs, advance } = setup({ answers: [new Error('401')] });
    const job = await jobs.start(input(), 'v1', 'client');
    expect((await jobs.status(job.id))?.status).toBe('queued');
    advance(LIMITS.lostMs + 1);

    expect(await jobs.status(job.id)).toMatchObject({
      status: 'failed',
      error: 'The render could not be followed.',
    });
  });

  it('keeps a finished job’s audio until the job itself is evicted', async () => {
    const big = Buffer.alloc(LIMITS.cacheBytes / 2 + 1).toString('base64');
    const { jobs } = setup({
      answers: [{ status: 'COMPLETED', output: { audioFlacBase64: big } }],
    });
    const first = await jobs.start(input(1), 'v1', 'client');
    await jobs.status(first.id);
    const second = await jobs.start(input(2), 'v1', 'client');
    await jobs.status(second.id);

    expect(jobs.audio(second.id)).toBeDefined();
    expect(await jobs.status(first.id)).toBeUndefined();
  });
});
