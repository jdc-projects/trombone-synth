import type { InferenceRequest, ModelsLock } from '@trombone-synth/contracts';
import { describe, expect, it } from 'vitest';

import type { QueueJob, RunpodQueue } from './runpod-queue.ts';
import { RunpodError, type ServerlessEndpoint } from './runpod.ts';
import { checkEndpoint, drainOthers, waitForRollout } from './worker-endpoint.ts';

const locked = (tag: string) => ({ tag, assets: {} as never });
const LOCK: ModelsLock = {
  version: 2,
  models: { professional: { default: locked('p') }, mine: { larger: locked('m') } },
};
const done = (modelVersion: string): QueueJob => ({
  status: 'COMPLETED',
  output: { audioFlacBase64: 'Zg==', modelVersion },
});

/** A clock that sleeping advances, and what was logged. */
function wait(limitMs = 60_000) {
  let clock = 0;
  const lines: string[] = [];
  return {
    lines,
    elapsed: () => clock,
    options: {
      limitMs,
      intervalMs: 10_000,
      now: () => clock,
      sleep: (ms: number) => {
        clock += ms;
        return Promise.resolve();
      },
      log: (line: string) => lines.push(line),
    },
  };
}

/** An endpoint whose every job answers `answers` in turn, the last one for good. */
function endpoint(answers: (tag: string) => (QueueJob | Error)[], refuse: Error[] = []) {
  const inputs: InferenceRequest[] = [];
  const stopped: string[] = [];
  const left = new Map<string, (QueueJob | Error)[]>();
  const queue: RunpodQueue = {
    run: (_, input) => {
      const refusal = refuse.shift();
      if (refusal) return Promise.reject(refusal);
      inputs.push(input);
      const tag = input.voice === 'professional' ? 'p' : 'm';
      left.set(tag, answers(tag));
      return Promise.resolve(tag);
    },
    status: (_, job) => {
      const rest = left.get(job) ?? [];
      const next = (rest.length > 1 ? rest.shift() : rest[0]) ?? new Error('no answer');
      return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
    },
    jobs: () => Promise.resolve(0),
  };
  const client = {
    stopEndpoint: (id: string) => {
      stopped.push(id);
      return Promise.resolve();
    },
  };
  return { queue, client, inputs, stopped };
}

describe('checkEndpoint', () => {
  it('renders with every deployed model, waiting through a cold start', async () => {
    const { queue, client, inputs, stopped } = endpoint((tag) => [
      { status: 'IN_QUEUE' },
      { status: 'IN_PROGRESS' },
      done(tag),
    ]);
    const { options, elapsed, lines } = wait();

    await checkEndpoint(queue, client, 'e', LOCK, options);

    expect(inputs.map(({ voice, variant }) => [voice, variant])).toEqual([
      ['professional', 'default'],
      ['open', 'larger'],
    ]);
    expect(inputs[0]?.f0Hz).toHaveLength(inputs[0]?.loudnessDb.length ?? 0);
    expect(elapsed()).toBe(30_000);
    expect(lines.slice(-2)).toEqual(['p renders', 'm renders']);
    expect(stopped).toEqual([]);
  });

  it('asks again after a passing failure, to start a render or to follow it', async () => {
    const { queue, client, inputs } = endpoint(
      (tag) => [new Error('timeout'), done(tag)],
      [new RunpodError(502, 'Bad Gateway')],
    );
    const { options } = wait();

    await checkEndpoint(queue, client, 'e', LOCK, options);
    expect(inputs).toHaveLength(2);
  });

  it.each<[string, QueueJob, string]>([
    ['a render that fails', { status: 'FAILED', error: 'no GPU' }, 'p did not render: no GPU'],
    ['a render Runpod drops', { status: 'TIMED_OUT' }, 'p did not render: TIMED_OUT'],
    [
      'a request the worker refuses',
      { status: 'COMPLETED', output: { error: 'No default model is loaded' } },
      'p did not render: No default model is loaded',
    ],
    ['another model', done('old'), 'p was rendered by old'],
  ])('fails on %s, and stops the endpoint', async (_, answer, message) => {
    const { queue, client, stopped } = endpoint(() => [answer]);

    await expect(checkEndpoint(queue, client, 'e', LOCK, wait().options)).rejects.toThrow(message);
    expect(stopped).toEqual(['e']);
  });

  it('fails at once on a key that may not use the endpoint', async () => {
    const { queue, client, stopped } = endpoint(() => [], [new RunpodError(401, 'Unauthorized')]);
    const { options, elapsed } = wait();

    await expect(checkEndpoint(queue, client, 'e', LOCK, options)).rejects.toThrow('401');
    expect(elapsed()).toBe(0);
    expect(stopped).toEqual(['e']);
  });

  it('gives up at the limit, naming the models still waiting', async () => {
    const { queue, client, stopped } = endpoint((tag) =>
      tag === 'p' ? [done('p')] : [{ status: 'IN_QUEUE' }],
    );

    await expect(checkEndpoint(queue, client, 'e', LOCK, wait().options)).rejects.toThrow(
      'After 1 minutes the new endpoint has not rendered m',
    );
    expect(stopped).toEqual(['e']);
  });

  it('reports why the check failed even when the endpoint cannot be stopped', async () => {
    const { queue } = endpoint(() => [{ status: 'FAILED' }]);
    const client = { stopEndpoint: () => Promise.reject(new Error('down')) };
    const { options, lines } = wait();

    await expect(checkEndpoint(queue, client, 'e', LOCK, options)).rejects.toThrow('FAILED');
    expect(lines.at(-1)).toContain('Could not stop the new endpoint');
  });
});

describe('waitForRollout', () => {
  const api = (updatedReplicas: number) => ({
    metadata: { generation: 1 },
    spec: { replicas: 2 },
    status: { observedGeneration: 1, replicas: 2, availableReplicas: 2, updatedReplicas },
  });

  it('waits until the API is rolled out, through a passing failure to ask', async () => {
    const answers = [() => Promise.reject(new Error('refused')), () => Promise.resolve(api(1))];
    const { options, elapsed } = wait();

    await waitForRollout(() => (answers.shift() ?? (() => Promise.resolve(api(2))))(), options);
    expect(elapsed()).toBe(20_000);
  });

  it('fails when old replicas are still there at the limit', async () => {
    const { options, elapsed } = wait();

    await expect(waitForRollout(() => Promise.resolve(api(1)), options)).rejects.toThrow(
      'the old worker endpoint is kept',
    );
    expect(elapsed()).toBe(60_000);
  });
});

describe('drainOthers', () => {
  const named = (id: string, name = `app-${id}`, max = 2): ServerlessEndpoint => ({
    id,
    name,
    workers: { min: 0, max },
  });

  /** Endpoints of which each reading of `old` gives the next of `jobs`, the last one for good. */
  function draining(
    jobs: (number | Error)[],
    endpoints = [named('new'), named('old')],
    refuse: Error[] = [],
  ) {
    const asked: string[] = [];
    const queue = {
      jobs: (id: string) => {
        asked.push(id);
        const next = (jobs.length > 1 ? jobs.shift() : jobs[0]) ?? 0;
        return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
      },
    } as RunpodQueue;
    const client = {
      endpoints: () => {
        const refusal = refuse.shift();
        return refusal ? Promise.reject(refusal) : Promise.resolve(endpoints);
      },
    };
    const drain = async (limitMs?: number) => {
      const { options, elapsed, lines } = wait(limitMs);
      await drainOthers(queue, client, 'new', 'app-', { ...options, settleMs: 20_000 });
      return { elapsed: elapsed(), lines };
    };
    return { drain, asked };
  }

  it('waits until the old endpoint has had no renders for a while', async () => {
    const { drain, asked } = draining([1, 0, 1, 0]);

    // Idle from 30 s.
    expect((await drain()).elapsed).toBe(50_000);
    expect(new Set(asked)).toEqual(new Set(['old']));
  });

  it('does not take an endpoint it cannot read for an idle one', async () => {
    expect((await draining([0, new Error('502'), 0]).drain()).elapsed).toBe(40_000);
  });

  it('asks again when the endpoints cannot be listed', async () => {
    const { drain } = draining([0], undefined, [new RunpodError(502, 'Bad Gateway')]);

    expect((await drain()).elapsed).toBe(30_000);
  });

  it('fails at once on a key it may not list them with', async () => {
    const { drain } = draining([0], undefined, [new RunpodError(403, 'Forbidden')]);

    await expect(drain()).rejects.toThrow('403');
  });

  it('stops waiting once no render could still be running', async () => {
    const { elapsed, lines } = await draining([1]).drain(40_000);

    expect(elapsed).toBe(40_000);
    expect(lines.at(-1)).toContain('past the longest a render lasts');
  });

  it('leaves alone other projects’ endpoints and those without workers', async () => {
    const { drain, asked } = draining(
      [1],
      [named('new'), named('theirs', 'other'), named('failed', 'app-failed', 0)],
    );

    expect((await drain()).elapsed).toBe(0);
    expect(asked).toEqual([]);
  });
});
