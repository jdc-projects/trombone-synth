/**
 * Wait for a serverless endpoint to finish replacing its workers after its image changes.
 *
 * Runpod replaces workers gradually: until it is done, idle workers on the old image still take
 * requests. The deploy waits here before the app offers anything only the new image can render
 * (docs/specs/architecture/inference.md#deploying-a-new-image).
 */
import { RunpodError, type Runpod, type Worker } from './runpod.ts';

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
/** Answers that will not change by asking again: a wrong key or endpoint. */
const FINAL = new Set([401, 403, 404]);

const pause = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/** The digest of an image reference, or the reference itself if it names none. */
const digest = (image: string) => image.slice(image.lastIndexOf('@') + 1);

const describe = (workers: Worker[]) =>
  workers.map((worker) => `${worker.id} (${worker.status})`).join(', ');

/** Workers still on an older image, or undefined if Runpod could not say this time. */
async function oldWorkers(
  client: Pick<Runpod, 'workers'>,
  endpoint: string,
  image: string,
  log: (line: string) => void,
): Promise<Worker[] | undefined> {
  try {
    return (await client.workers(endpoint)).filter(
      (worker) => worker.isStale || digest(worker.image) !== digest(image),
    );
  } catch (error) {
    if (error instanceof RunpodError && FINAL.has(error.status)) throw error;
    log(`Could not list the workers (${String(error)}); asking again`);
    return undefined;
  }
}

/**
 * Resolves once two listings in a row find every worker on `image`, so a listing taken before
 * Runpod has marked the old workers cannot end the wait.
 */
export async function waitForRollout(
  client: Pick<Runpod, 'workers'>,
  endpoint: string,
  rollout: Rollout,
): Promise<void> {
  const { image, limitMs, intervalMs, now = Date.now, sleep = pause, log = console.log } = rollout;
  const started = now();
  let clean = 0;
  let last: Worker[] = [];
  for (;;) {
    const old = await oldWorkers(client, endpoint, image, log);
    if (old) last = old;
    clean = old?.length === 0 ? clean + 1 : 0;
    if (clean === 2) {
      log('Every worker runs the new image');
      return;
    }
    const waited = now() - started;
    if (waited >= limitMs) {
      throw new Error(
        `Workers still run an older image after ${Math.round(waited / MINUTE).toString()} minutes: ${describe(last) || 'none listed'}`,
      );
    }
    if (old?.length)
      log(`${old.length.toString()} workers still run an older image: ${describe(old)}`);
    await sleep(intervalMs);
  }
}
