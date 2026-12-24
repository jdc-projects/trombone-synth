/**
 * Checks a new worker endpoint before the app moves to it, and waits for the old one's renders
 * after: docs/specs/architecture/inference.md#deploying-a-new-image.
 */
import {
  FRAME_RATE_HZ,
  type InferenceRequest,
  type ModelsLock,
  type TrainedVariant,
  VOICES,
} from '@trombone-synth/contracts';

import { type Deployment, isRolledOut } from './kubernetes.ts';
import type { QueueJob, RunpodQueue } from './runpod-queue.ts';
import { type Runpod, RunpodError, type ServerlessEndpoint } from './runpod.ts';

interface Wait {
  limitMs: number;
  intervalMs: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  log?: (line: string) => void;
}

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** A wrong key: asking again would not help. */
const refused = (error: unknown) =>
  error instanceof RunpodError && (error.status === 401 || error.status === 403);

/** The endpoint cannot be used, however long it is given. */
class Failed extends Error {}

/** A test render: a second of one deployed model, which must answer with its own release. */
interface TestRender {
  tag: string;
  input: InferenceRequest;
  job?: string;
}

/** One for each deployed model and variant. */
function testRenders({ models }: ModelsLock): TestRender[] {
  return Object.entries(models).flatMap(([model, variants]) => {
    const voice = VOICES.find((each) => each.model === model)?.id;
    if (!voice) return [];
    return Object.entries(variants).map(([variant, { tag }]) => ({
      tag,
      input: {
        version: 1 as const,
        voice,
        variant: variant as TrainedVariant,
        f0Hz: Array<number>(FRAME_RATE_HZ).fill(220),
        loudnessDb: Array<number>(FRAME_RATE_HZ).fill(-30),
      },
    }));
  });
}

/** Why a finished job is not the render asked for, if it is not. */
function problem(tag: string, { status, output, error }: QueueJob): string | undefined {
  if (status !== 'COMPLETED' || !output?.audioFlacBase64) {
    return `${tag} did not render: ${output?.error ?? error ?? status}`;
  }
  if (output.modelVersion === tag) return undefined;
  return `${tag} was rendered by ${output.modelVersion ?? 'an unknown model'}`;
}

/** Starts the render, or asks after it: whether it is done. Throws if it can never be. */
async function advance(queue: RunpodQueue, endpoint: string, render: TestRender, ttlMs: number) {
  if (!render.job) {
    render.job = await queue.run(endpoint, render.input, ttlMs);
    return false;
  }
  const job = await queue.status(endpoint, render.job);
  if (job.status === 'IN_QUEUE' || job.status === 'IN_PROGRESS') return false;
  const wrong = problem(render.tag, job);
  if (wrong) throw new Failed(wrong);
  return true;
}

/** The renders not done yet, each started or asked after once. */
async function remaining(
  queue: RunpodQueue,
  endpoint: string,
  renders: TestRender[],
  ttlMs: number,
  log: (line: string) => void,
): Promise<TestRender[]> {
  const left: TestRender[] = [];
  for (const render of renders) {
    const done = await advance(queue, endpoint, render, ttlMs).catch((error: unknown) => {
      if (error instanceof Failed || refused(error)) throw error;
      log(`Could not ask about ${render.tag} (${String(error)}); asking again`);
      return false;
    });
    if (done) log(`${render.tag} renders`);
    else left.push(render);
  }
  return left;
}

/**
 * Resolves once the endpoint has rendered with every deployed model. If it does not, its maximum
 * workers are set to 0, so endpoints whose deploys failed cannot add to what may run at once; the
 * next apply of the same image sets them back.
 */
export async function checkEndpoint(
  queue: RunpodQueue,
  client: Pick<Runpod, 'stopEndpoint'>,
  endpoint: string,
  lock: ModelsLock,
  { limitMs, intervalMs, now = Date.now, sleep = pause, log = console.log }: Wait,
): Promise<void> {
  const started = now();
  try {
    let left = await remaining(queue, endpoint, testRenders(lock), limitMs, log);
    while (left.length > 0) {
      if (now() - started >= limitMs) {
        const minutes = Math.round(limitMs / 60_000).toString();
        const tags = left.map(({ tag }) => tag).join(', ');
        throw new Failed(`After ${minutes} minutes the new endpoint has not rendered ${tags}`);
      }
      log(`Waiting for ${left.length.toString()} test renders`);
      await sleep(intervalMs);
      left = await remaining(queue, endpoint, left, limitMs, log);
    }
  } catch (error) {
    await client.stopEndpoint(endpoint).catch((stopping: unknown) => {
      log(`Could not stop the new endpoint (${String(stopping)})`);
    });
    throw error;
  }
}

/**
 * Resolves once the API's deployment is rolled out, and throws if it is not in time: until then old
 * replicas may be on the old endpoint, which must not be deleted.
 */
export async function waitForRollout(
  read: () => Promise<Deployment>,
  { limitMs, intervalMs, now = Date.now, sleep = pause, log = console.log }: Wait,
): Promise<void> {
  const started = now();
  for (;;) {
    const done = await read().then(isRolledOut, (error: unknown) => {
      log(`Could not read the API's rollout (${String(error)}); asking again`);
      return false;
    });
    if (done) return;
    if (now() - started >= limitMs) {
      throw new Error("The API's rollout is not complete, so the old worker endpoint is kept");
    }
    log("Waiting for the API's rollout");
    await sleep(intervalMs);
  }
}

/** How many jobs the endpoints have between them. */
async function jobsOn(queue: RunpodQueue, endpoints: ServerlessEndpoint[]): Promise<number> {
  const jobs = await Promise.all(endpoints.map(({ id }) => queue.jobs(id)));
  return jobs.reduce((sum, count) => sum + count, 0);
}

/**
 * Resolves once the project's other endpoints have had no jobs for `settleMs`, long enough for the
 * app to fetch the last renders; OpenTofu then deletes them, which cancels any job left. No render
 * lasts longer than `limitMs`, so after that it stops waiting. One that may have no workers is an
 * endpoint that failed its check, so has no renders.
 */
export async function drainOthers(
  queue: RunpodQueue,
  client: Pick<Runpod, 'endpoints'>,
  current: string,
  prefix: string,
  {
    limitMs,
    intervalMs,
    settleMs,
    now = Date.now,
    sleep = pause,
    log = console.log,
  }: Wait & { settleMs: number },
): Promise<void> {
  const isOther = ({ id, name, workers }: ServerlessEndpoint) =>
    id !== current && name.startsWith(prefix) && workers.max > 0;
  const started = now();
  let idleSince: number | undefined;
  while (now() - started < limitMs) {
    try {
      const others = (await client.endpoints()).filter(isOther);
      const jobs = await jobsOn(queue, others);
      if (jobs) log(`${jobs.toString()} renders are left on another endpoint`);
      idleSince = jobs ? undefined : (idleSince ?? now());
      if (others.length === 0 || (idleSince !== undefined && now() - idleSince >= settleMs)) {
        log('No renders are left on another endpoint');
        return;
      }
    } catch (error) {
      if (refused(error)) throw error;
      idleSince = undefined;
      log(`Could not read the other endpoints (${String(error)}); asking again`);
    }
    await sleep(intervalMs);
  }
  log('Another endpoint still has renders, or cannot be read, past the longest a render lasts');
}
