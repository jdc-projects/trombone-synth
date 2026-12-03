/**
 * Wait for a serverless endpoint to finish replacing its workers after its image changes.
 *
 * Runpod replaces workers gradually: until it is done, idle workers on the old image still take
 * requests. The deploy waits here before the app offers anything only the new image can render
 * (docs/specs/architecture/inference.md#deploying-a-new-image).
 */
import type { Runpod } from './runpod.ts';

interface Rollout {
  /** The image every worker must run, as the endpoint names it. */
  image: string;
  limitMs: number;
  intervalMs: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  log?: (line: string) => void;
}

const MINUTE = 60_000;

const pause = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

export async function waitForRollout(
  client: Pick<Runpod, 'workers'>,
  endpoint: string,
  rollout: Rollout,
): Promise<void> {
  const { image, limitMs, intervalMs, now = Date.now, sleep = pause, log = console.log } = rollout;
  const started = now();
  for (;;) {
    const old = (await client.workers(endpoint)).filter(
      (worker) => worker.isStale || worker.image !== image,
    );
    if (old.length === 0) {
      log('Every worker runs the new image');
      return;
    }
    const waited = now() - started;
    if (waited >= limitMs) {
      throw new Error(
        `${old.length.toString()} workers still run an older image after ${Math.round(waited / MINUTE).toString()} minutes`,
      );
    }
    log(`${old.length.toString()} workers still run an older image; waiting`);
    await sleep(intervalMs);
  }
}
