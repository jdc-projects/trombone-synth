import { describe, expect, it } from 'vitest';

import { RunpodError, type Worker } from './runpod.ts';
import { waitForRollout } from './worker-rollout.ts';

const NEW = 'ghcr.io/o/model@sha256:new';
const worker = (image: string, isStale = !image.endsWith('sha256:new')): Worker => ({
  id: image,
  image,
  isStale,
  status: 'IDLE',
});

type Listing = Worker[] | Error;

/** Answers each listing in turn, the last one forever, on a clock that sleeping advances. */
function endpoint(...listings: Listing[]) {
  let clock = 0;
  const lines: string[] = [];
  const asked: string[] = [];
  const terminated: string[] = [];
  const last = listings.at(-1) ?? [];
  const client = {
    workers: (id: string) => {
      asked.push(id);
      const next = listings.shift() ?? last;
      return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
    },
    terminate: (id: string) => {
      terminated.push(id);
      return Promise.resolve();
    },
  };
  const rollout = {
    image: NEW,
    graceMs: Infinity,
    limitMs: 10_000,
    intervalMs: 3_000,
    now: () => clock,
    sleep: (ms: number) => {
      clock += ms;
      return Promise.resolve();
    },
    log: (line: string) => lines.push(line),
  };
  return { client, rollout, lines, asked, terminated, elapsed: () => clock };
}

describe('waitForRollout', () => {
  it('ends after two listings in a row with no workers', async () => {
    const { client, rollout, lines, asked, elapsed } = endpoint([]);

    await waitForRollout(client, 'e', rollout);

    expect(asked).toEqual(['e', 'e']);
    expect(elapsed()).toBe(3_000);
    expect(lines).toEqual(['Every worker runs the new image']);
  });

  it('waits until no worker runs an older image, naming the old ones', async () => {
    const { client, rollout, lines, elapsed } = endpoint(
      [worker('old'), worker(NEW)],
      [worker('old'), worker(NEW)],
      [worker(NEW), worker(NEW)],
    );

    await waitForRollout(client, 'e', rollout);

    expect(elapsed()).toBe(9_000);
    expect(lines).toEqual([
      '1 workers still run an older image: old (IDLE)',
      '1 workers still run an older image: old (IDLE)',
      'Every worker runs the new image',
    ]);
  });

  it('starts counting again when an old worker reappears', async () => {
    const { client, rollout, elapsed } = endpoint([], [worker('old')], [], []);

    await waitForRollout(client, 'e', rollout);

    expect(elapsed()).toBe(9_000);
  });

  it('counts a stale worker as old even if its image matches', async () => {
    const { client, rollout, elapsed } = endpoint([worker(NEW, true)], [worker(NEW)]);

    await waitForRollout(client, 'e', rollout);

    expect(elapsed()).toBe(6_000);
  });

  it('counts a worker on another digest as old even if Runpod has not marked it stale', async () => {
    const { client, rollout, elapsed } = endpoint(
      [worker('ghcr.io/o/model@sha256:old', false)],
      [],
    );

    await waitForRollout(client, 'e', rollout);

    expect(elapsed()).toBe(6_000);
  });

  it('matches workers by digest, however the image is written', async () => {
    const { client, rollout, elapsed } = endpoint([worker('GHCR.io/O/Model@sha256:new', false)]);

    await waitForRollout(client, 'e', rollout);

    expect(elapsed()).toBe(3_000);
  });

  it('asks again after a failed listing, and does not count it as clean', async () => {
    const { client, rollout, lines, elapsed } = endpoint(
      [],
      new RunpodError(502, 'bad gateway'),
      [],
      [],
    );

    await waitForRollout(client, 'e', rollout);

    expect(elapsed()).toBe(9_000);
    expect(lines[0]).toBe(
      'Could not list the workers (Error: Runpod answered 502: bad gateway); asking again',
    );
  });

  it('gives up at once on a wrong key or endpoint', async () => {
    for (const status of [401, 403, 404]) {
      const { client, rollout, elapsed } = endpoint(new RunpodError(status, 'no'));

      await expect(waitForRollout(client, 'e', rollout)).rejects.toThrow(String(status));
      expect(elapsed()).toBe(0);
    }
  });

  it('fails once the limit passes, naming the workers still on an older image', async () => {
    const old = [worker('old'), { ...worker('older'), status: 'THROTTLED' }, worker(NEW)];
    const { client, rollout, elapsed } = endpoint(old, new Error('timed out'));

    await expect(
      waitForRollout(client, 'e', { ...rollout, limitMs: 120_000, intervalMs: 60_000 }),
    ).rejects.toThrow(
      'Workers still run an older image after 2 minutes: old (IDLE), older (THROTTLED)',
    );
    expect(elapsed()).toBe(120_000);
  });

  it('says so when the limit passes without a single listing', async () => {
    const { client, rollout } = endpoint(new Error('timed out'));

    await expect(waitForRollout(client, 'e', rollout)).rejects.toThrow(
      'after 0 minutes: none listed',
    );
  });

  it('terminates old workers that outstay the grace period one listing apart, idle ones last', async () => {
    const throttled = { ...worker('older'), status: 'THROTTLED' };
    const both = [worker('old'), throttled, worker(NEW)];
    const one = [worker('old'), worker(NEW)];
    // Listed at 0, 3 and 6 s, and again just before each worker goes.
    const { client, rollout, lines, terminated, elapsed } = endpoint(both, both, both, one, one, [
      worker(NEW),
    ]);

    await waitForRollout(client, 'e', { ...rollout, limitMs: 20_000, graceMs: 3_000 });

    expect(terminated).toEqual(['older', 'old']);
    expect(elapsed()).toBe(12_000);
    expect(lines).toContain('Terminated older (THROTTLED), which Runpod had not replaced');
  });

  it('stops terminating when the new worker loses its GPU', async () => {
    const both = [worker('old'), worker('older'), worker(NEW)];
    const { client, rollout, terminated } = endpoint(both, both, [
      worker('older'),
      { ...worker(NEW), status: 'THROTTLED' },
    ]);

    await expect(waitForRollout(client, 'e', { ...rollout, graceMs: 0 })).rejects.toThrow('older');
    expect(terminated).toEqual(['old']);
  });

  it('moves on from a worker that will not go, then tries it again', async () => {
    const stuck = { ...worker('stuck'), status: 'THROTTLED' };
    const { client, rollout, terminated } = endpoint([stuck, worker('old'), worker(NEW)]);

    await expect(waitForRollout(client, 'e', { ...rollout, graceMs: 0 })).rejects.toThrow('stuck');
    expect(terminated).toEqual(['stuck', 'old', 'stuck', 'old']);
  });

  it('terminates an unhealthy worker, whatever its uptime', async () => {
    const crashed = { ...worker('old'), status: 'UNHEALTHY', uptimeSeconds: 1200 };
    const both = [crashed, worker(NEW)];
    const { client, rollout, terminated } = endpoint(both, both, [worker(NEW)]);

    await waitForRollout(client, 'e', { ...rollout, graceMs: 0 });

    expect(terminated).toEqual(['old']);
  });

  it('terminates none before the grace period ends', async () => {
    const both = [worker('old'), worker(NEW)];
    const { client, rollout, terminated } = endpoint(both, both, [worker(NEW)]);

    await waitForRollout(client, 'e', { ...rollout, graceMs: 3_001 });

    expect(terminated).toEqual([]);
  });

  it.each(['INITIALIZING', 'THROTTLED', 'UNHEALTHY'])(
    'keeps the old workers while the only new one is %s',
    async (status) => {
      const { client, rollout, terminated } = endpoint([worker('old'), { ...worker(NEW), status }]);

      await expect(waitForRollout(client, 'e', { ...rollout, graceMs: 0 })).rejects.toThrow('old');
      expect(terminated).toEqual([]);
    },
  );

  it.each([
    ['RUNNING', undefined],
    ['IDLE', 0],
    ['IDLE', 40],
  ])('never terminates a worker that is up (%s, up %s s)', async (status, uptimeSeconds) => {
    const rendering = { ...worker('old'), status, uptimeSeconds };
    const { client, rollout, terminated } = endpoint(
      [worker('old'), worker(NEW)],
      [rendering, worker(NEW)],
    );

    await expect(waitForRollout(client, 'e', { ...rollout, graceMs: 0 })).rejects.toThrow(
      `old (${status})`,
    );
    expect(terminated).toEqual([]);
  });

  it('reports a worker it cannot terminate, and waits on to the limit', async () => {
    const { client, rollout, lines, elapsed } = endpoint([worker('old'), worker(NEW)]);
    const refused = {
      ...client,
      terminate: () => Promise.reject(new RunpodError(403, 'no pods:write')),
    };

    await expect(waitForRollout(refused, 'e', { ...rollout, graceMs: 0 })).rejects.toThrow(
      'Workers still run an older image',
    );
    expect(elapsed()).toBe(12_000);
    expect(lines).toContain('Could not terminate old (Error: Runpod answered 403: no pods:write)');
  });
});
