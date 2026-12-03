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
  const last = listings.at(-1) ?? [];
  const client = {
    workers: (id: string) => {
      asked.push(id);
      const next = listings.shift() ?? last;
      return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
    },
  };
  const rollout = {
    image: NEW,
    limitMs: 10_000,
    intervalMs: 3_000,
    now: () => clock,
    sleep: (ms: number) => {
      clock += ms;
      return Promise.resolve();
    },
    log: (line: string) => lines.push(line),
  };
  return { client, rollout, lines, asked, elapsed: () => clock };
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
});
