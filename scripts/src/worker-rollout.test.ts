import { describe, expect, it } from 'vitest';

import type { Worker } from './runpod.ts';
import { waitForRollout } from './worker-rollout.ts';

const NEW = 'model@sha256:new';
const worker = (image: string, isStale = image !== NEW): Worker => ({
  id: image,
  image,
  isStale,
  status: 'IDLE',
});

/** Answers each listing in turn, the last one forever, on a clock that sleeping advances. */
function endpoint(...listings: Worker[][]) {
  let clock = 0;
  const lines: string[] = [];
  const asked: string[] = [];
  const client = {
    workers: (id: string) => {
      asked.push(id);
      return Promise.resolve(listings.shift() ?? []);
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
  it('returns at once when the endpoint has no workers', async () => {
    const { client, rollout, lines, asked, elapsed } = endpoint([]);

    await waitForRollout(client, 'e', rollout);

    expect(asked).toEqual(['e']);
    expect(elapsed()).toBe(0);
    expect(lines).toEqual(['Every worker runs the new image']);
  });

  it('waits until no worker runs an older image', async () => {
    const { client, rollout, lines, elapsed } = endpoint(
      [worker('old'), worker(NEW)],
      [worker('old'), worker(NEW)],
      [worker(NEW), worker(NEW)],
    );

    await waitForRollout(client, 'e', rollout);

    expect(elapsed()).toBe(6_000);
    expect(lines).toEqual([
      '1 workers still run an older image; waiting',
      '1 workers still run an older image; waiting',
      'Every worker runs the new image',
    ]);
  });

  it('counts a stale worker as old even if its image matches', async () => {
    const { client, rollout, elapsed } = endpoint([worker(NEW, true)], [worker(NEW)]);

    await waitForRollout(client, 'e', rollout);

    expect(elapsed()).toBe(3_000);
  });

  it('counts a worker on another image as old even if Runpod has not marked it stale', async () => {
    const { client, rollout, elapsed } = endpoint([worker('old', false)], [worker(NEW)]);

    await waitForRollout(client, 'e', rollout);

    expect(elapsed()).toBe(3_000);
  });

  it('fails once the limit passes with workers still on an older image', async () => {
    const old = [worker('old'), worker('older'), worker(NEW)];
    const { client, rollout, elapsed } = endpoint(old, old, old, old, old, old);

    await expect(
      waitForRollout(client, 'e', { ...rollout, limitMs: 120_000, intervalMs: 60_000 }),
    ).rejects.toThrow('2 workers still run an older image after 2 minutes');
    expect(elapsed()).toBe(120_000);
  });
});
