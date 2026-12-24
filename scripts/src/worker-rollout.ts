/**
 * Wait for a serverless endpoint to finish replacing its workers after its image changes.
 *
 * Runpod replaces workers gradually: until it is done, idle workers on the old image still take
 * requests. It can also stop part way, so old workers that outstay a grace period are terminated.
 * The deploy waits here before the app offers anything only the new image can render
 * (docs/specs/architecture/inference.md#deploying-a-new-image).
 */
import { RunpodError, type Runpod, type Worker } from './runpod.ts';

interface Rollout {
  /** The image every worker must run, as the endpoint names it. */
  image: string;
  /** How long Runpod has to replace the workers itself. */
  graceMs: number;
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

/** Statuses of a worker that has started, so can take requests. */
const READY = new Set(['IDLE', 'RUNNING']);

/**
 * Whether a worker may be rendering. The uptime comes too, as Runpod may not know which workers
 * have a job when it gives their status. An unhealthy one has crashed, so is not rendering.
 */
const isUp = ({ status, uptimeSeconds }: Worker) =>
  status === 'RUNNING' || (status !== 'UNHEALTHY' && typeof uptimeSeconds === 'number');

/** The workers on an older image, and whether one on the new image can take requests. */
interface Listing {
  old: Worker[];
  ready: boolean;
}

/** The endpoint's workers now, or undefined if Runpod could not say this time. */
async function list(
  client: Pick<Runpod, 'workers'>,
  endpoint: string,
  { image, log = console.log }: Rollout,
): Promise<Listing | undefined> {
  try {
    const workers = await client.workers(endpoint);
    const isOld = (worker: Worker) => worker.isStale || digest(worker.image) !== digest(image);
    return {
      old: workers.filter(isOld),
      ready: workers.some((worker) => !isOld(worker) && READY.has(worker.status)),
    };
  } catch (error) {
    if (error instanceof RunpodError && FINAL.has(error.status)) throw error;
    log(`Could not list the workers (${String(error)}); asking again`);
    return undefined;
  }
}

/**
 * Terminate one old worker that is scaled down, while one on the new image can take requests. One
 * at a time, so Runpod can start each replacement and this stops if the new worker loses its GPU;
 * those that cannot take requests go first. Workers are listed again just before it goes. `tries`
 * counts each worker's terminations, so one that stays does not hold up the rest.
 */
async function removeOne(
  client: Pick<Runpod, 'workers' | 'terminate'>,
  endpoint: string,
  rollout: Rollout,
  tries: Map<string, number>,
): Promise<void> {
  const { log = console.log } = rollout;
  const current = await list(client, endpoint, rollout);
  if (!current?.ready) return;
  const triesOf = ({ id }: Worker) => tries.get(id) ?? 0;
  const [worker] = current.old
    .filter((each) => !isUp(each))
    .sort(
      (a, b) =>
        triesOf(a) - triesOf(b) || Number(READY.has(a.status)) - Number(READY.has(b.status)),
    );
  if (!worker) return;
  tries.set(worker.id, triesOf(worker) + 1);
  try {
    await client.terminate(worker.id);
    log(`Terminated ${describe([worker])}, which Runpod had not replaced`);
  } catch (error) {
    log(`Could not terminate ${worker.id} (${String(error)})`);
  }
}

/**
 * Resolves once two listings in a row find every worker on `image`, so a listing taken before
 * Runpod has marked the old workers cannot end the wait. Old workers still there after `graceMs`
 * are terminated, one after each listing.
 */
export async function waitForRollout(
  client: Pick<Runpod, 'workers' | 'terminate'>,
  endpoint: string,
  rollout: Rollout,
): Promise<void> {
  const {
    graceMs,
    limitMs,
    intervalMs,
    now = Date.now,
    sleep = pause,
    log = console.log,
  } = rollout;
  const started = now();
  let clean = 0;
  let last: Worker[] = [];
  const tries = new Map<string, number>();
  for (;;) {
    const old = (await list(client, endpoint, rollout))?.old;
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
    if (old?.length) {
      log(`${old.length.toString()} workers still run an older image: ${describe(old)}`);
      if (waited >= graceMs) await removeOne(client, endpoint, rollout, tries);
    }
    await sleep(intervalMs);
  }
}
