/**
 * Launching a training pod safely: docs/specs/architecture/training.md. Everything with side
 * effects arrives in `Launcher`, so the rules can be tested against fakes.
 */
import type { TrainedVariant } from '@trombone-synth/contracts';

import type { GitHub, Release } from '../github.ts';
import { RunpodError, secretReference, type CreatePod, type Pod, type Runpod } from '../runpod.ts';

export type Model = 'professional' | 'mine';
type Trigger = 'local' | 'actions';

/** Every project pod's name starts with this, so the reaper and the metrics can find them. */
export const POD_PREFIX = 'trombone-synth-train-';
/** Training refuses to start below this balance in USD (docs/specs/operations/budget.md). */
export const BALANCE_FLOOR = 150;
// The stock image whose CUDA and PyTorch match the locked build; Runpod hosts often cache it.
const IMAGE =
  'runpod/pytorch:2.2.0-cu1320-torch2150-ubuntu2404@sha256:be2b1487f7e8bf5f9d5c1f8cabbf62538d69e14093378ccc89febfc5ff678e65';
const MIN_CUDA = '13.2';
export const SECRETS = {
  release: 'trombone-synth-release-token',
  terminate: 'trombone-synth-training-key',
} as const;

const MINUTE = 60_000;

/** How each kind of run is placed and bounded. */
export const KINDS = {
  smoke: {
    // The cheapest GPUs first: a smoke run proves the path, not the model.
    gpus: [
      'NVIDIA RTX A4500',
      'NVIDIA RTX A5000',
      'NVIDIA RTX 2000 Ada Generation',
      'NVIDIA RTX A4000',
      'NVIDIA GeForce RTX 3090',
    ],
    deadlineMs: 20 * MINUTE,
    // Left after training for the resynthesis metrics and publishing.
    reserveMs: 4 * MINUTE,
  },
  full: {
    gpus: ['NVIDIA GeForce RTX 4090', 'NVIDIA RTX A5000', 'NVIDIA GeForce RTX 3090', 'NVIDIA L4'],
    deadlineMs: 4 * 60 * MINUTE,
    reserveMs: 20 * MINUTE,
  },
} as const;

/**
 * A full run's deadline by variant. The default takes under an hour on these GPUs; three times the
 * steps take about three times as long, and the larger network about half as long again a step.
 */
export const FULL_DEADLINE_MS: Record<TrainedVariant, number> = {
  default: KINDS.full.deadlineMs,
  'second-seed': KINDS.full.deadlineMs,
  larger: KINDS.full.deadlineMs,
  longer: 6 * 60 * MINUTE,
  'larger-longer': 9 * 60 * MINUTE,
};

export interface Git {
  /** Paths with uncommitted changes, untracked files included. */
  changes(): string[];
  /** Whether HEAD is on the remote. */
  pushed(): boolean;
  head(): string;
  /** Commits the working tree on top of HEAD and pushes it to a temporary branch. */
  snapshot(): { commit: string; branch: string };
  /** Deletes a snapshot branch that no release will clean up. */
  discard(branch: string): void;
}

export interface Launcher {
  runpod: Runpod;
  github: GitHub;
  /** GitHub as the pod will see it, with the release token. */
  releaseGitHub: GitHub;
  git: Git;
  /** The release tag a run would publish, from the model's own code (`--tag`). */
  tag(model: Model, variant: TrainedVariant, smoke: boolean): string;
  bootstrap: string;
  repository: string;
  releaseToken: string;
  trainingKey: string;
  now(): number;
  sleep(ms: number): Promise<void>;
  log(line: string): void;
}

export interface Request {
  model: Model;
  variant: TrainedVariant;
  smoke: boolean;
  dev: boolean;
  wait: boolean;
  trigger: Trigger;
}

type Outcome =
  | { kind: 'exists'; tag: string }
  | { kind: 'launched'; tag: string; pod: Pod }
  | { kind: 'published'; tag: string; release: Release }
  /** `costUsd` estimates what the pod billed, as no release records it. */
  | { kind: 'failed'; tag: string; reason: string; costUsd: number };

export class Refusal extends Error {}

export function podName(model: Model, variant: TrainedVariant, smoke: boolean): string {
  const named = variant === 'default' ? model : `${model}-${variant}`;
  return `${POD_PREFIX}${named}${smoke ? '-smoke' : ''}`;
}

const RETRIES = 3;

/**
 * What to do after a failed create, following Runpod's advice: 400 (which includes no capacity)
 * and 403 move to the next GPU, 429, 5xx and network failures are retried, anything else stops.
 */
function next(error: unknown): 'next-gpu' | 'retry' | 'stop' {
  const status = error instanceof RunpodError ? error.status : undefined;
  if (status === 400 || status === 403) return 'next-gpu';
  if (status === undefined || status === 429 || status >= 500) return 'retry';
  return 'stop';
}

/** A pod Runpod may have created although its answer was lost, so it is never left unknown. */
async function made(launcher: Launcher, name: string): Promise<Pod | undefined> {
  const pods = await launcher.runpod.pods().catch(() => []);
  return pods.find((pod) => pod.name === name && pod.status !== 'TERMINATED');
}

/** The pod, or why this GPU cannot have it. */
async function createOn(launcher: Launcher, body: CreatePod): Promise<Pod | string> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await launcher.runpod.createPod(body);
    } catch (error) {
      const action = next(error);
      if (action === 'next-gpu') return (error as Error).message;
      const pod = await made(launcher, body.name);
      if (pod) return pod;
      if (action === 'stop' || attempt === RETRIES) throw error;
      await launcher.sleep(attempt * 10_000);
    }
  }
}

async function create(
  launcher: Launcher,
  gpus: readonly string[],
  body: (gpu: string) => CreatePod,
): Promise<Pod> {
  let last = '';
  for (const gpu of gpus) {
    const result = await createOn(launcher, body(gpu));
    if (typeof result !== 'string') return result;
    last = result;
    launcher.log(`${gpu}: ${last}`);
  }
  throw new Refusal(`No GPU could be placed. Last answer: ${last}`);
}

/** The tree must be committed and pushed, unless `--dev` snapshots it. */
function checkTree(launcher: Launcher): void {
  const changes = launcher.git.changes();
  if (changes.length > 0) {
    throw new Refusal(`Commit or stash first (or use --dev): ${changes.join(', ')}`);
  }
  if (!launcher.git.pushed()) throw new Refusal('Push this commit first (or use --dev)');
}

async function checkBalance(launcher: Launcher): Promise<void> {
  const balance = await launcher.runpod.balance();
  if (balance < BALANCE_FLOOR) {
    throw new Refusal(
      `The balance is $${balance.toFixed(2)}, below the $${BALANCE_FLOOR.toString()} floor`,
    );
  }
  launcher.log(`Balance $${balance.toFixed(2)}`);
}

/**
 * One run per model and variant at a time, and a release token the pod can actually use. Several
 * variants may run together: the balance floor is checked as each starts, so start no more than
 * the balance above it can carry at their deadlines (docs/specs/operations/budget.md).
 */
async function checkPod(launcher: Launcher, name: string): Promise<void> {
  const running = (await launcher.runpod.pods()).filter(
    (pod) => pod.name === name && pod.status !== 'TERMINATED',
  );
  if (running.length > 0) {
    throw new Refusal(`${name} is already running (${running.map((pod) => pod.id).join(', ')})`);
  }
  // The pod fetches the commit and publishes with this token; without access it would fail
  // only after the GPU was paid for.
  if (!(await launcher.releaseGitHub.readable())) {
    throw new Refusal(`RELEASE_GITHUB_TOKEN cannot see ${launcher.repository}`);
  }
}

interface Source {
  commit: string;
  suffix: string;
  branch?: string;
}

/** The commit to train: HEAD, or for `--dev` a pushed snapshot of the working tree. */
function source(launcher: Launcher, dev: boolean): Source {
  if (!dev) return { commit: launcher.git.head(), suffix: '' };
  const { commit, branch } = launcher.git.snapshot();
  launcher.log(`Pushed the working tree to ${branch}`);
  return { commit, branch, suffix: `-dev-${commit.slice(0, 7)}` };
}

const seconds = (ms: number) => Math.floor(ms / 1000).toString();

function podBody(
  launcher: Launcher,
  request: Request,
  from: Source,
  times: { launchedAt: number; deadline: number; stopAt: number },
): (gpu: string) => CreatePod {
  return (gpu) => ({
    name: podName(request.model, request.variant, request.smoke),
    image: IMAGE,
    gpu: { id: gpu, count: 1, minCudaVersion: MIN_CUDA },
    cloud: 'SECURE',
    disk: 40,
    mounts: { persistent: { size: 10, path: '/state' } },
    env: {
      TROMBONE_DEADLINE: seconds(times.deadline),
      TROMBONE_STOP_AT: seconds(times.stopAt),
      TROMBONE_LAUNCHED_AT: seconds(times.launchedAt),
      TROMBONE_MODEL: request.model,
      TROMBONE_VARIANT: request.variant,
      TROMBONE_SMOKE: request.smoke ? '1' : '0',
      TROMBONE_SUFFIX: from.suffix,
      TROMBONE_TRIGGER: request.trigger,
      TROMBONE_COMMIT: from.commit,
      TROMBONE_REPOSITORY: launcher.repository,
      RELEASE_GITHUB_TOKEN: secretReference(SECRETS.release),
      TROMBONE_TERMINATE_KEY: secretReference(SECRETS.terminate),
    },
    entrypoint: ['bash', '-c'],
    cmd: [launcher.bootstrap],
  });
}

/** Checks every rule, then starts the pod; with `wait`, also waits for its release. */
export async function launch(launcher: Launcher, request: Request): Promise<Outcome> {
  const { model, variant, smoke, dev } = request;
  const kind = smoke ? KINDS.smoke : { ...KINDS.full, deadlineMs: FULL_DEADLINE_MS[variant] };
  if (!dev) checkTree(launcher);
  await checkBalance(launcher);

  const base = launcher.tag(model, variant, smoke);
  // A full run with the same code, config and data has nothing new to learn. Smoke and dev runs
  // prove the path and replace their last release, so they always run.
  if (!smoke && !dev && (await launcher.github.release(base))) {
    launcher.log(`${base} is already published; nothing to do`);
    return { kind: 'exists', tag: base };
  }
  await checkPod(launcher, podName(model, variant, smoke));

  // Only once every check has passed, so a refused run leaves no branch behind.
  const from = source(launcher, dev);
  const tag = base + from.suffix;

  // Secrets, so the pod's readable environment shows placeholders and never the values.
  await launcher.runpod.putSecret(SECRETS.release, launcher.releaseToken);
  await launcher.runpod.putSecret(SECRETS.terminate, launcher.trainingKey);

  const launchedAt = launcher.now();
  const deadline = launchedAt + kind.deadlineMs;
  const times = { launchedAt, deadline, stopAt: deadline - kind.reserveMs };
  const pod = await create(launcher, kind.gpus, podBody(launcher, request, from, times));
  launcher.log(
    `Started pod ${pod.id} on ${pod.gpu?.id ?? 'a GPU'} at $${pod.cost.toString()}/h; ` +
      `it terminates itself by ${new Date(deadline).toISOString()}`,
  );
  if (!request.wait) return { kind: 'launched', tag, pod };
  const outcome = await wait(launcher, pod, tag, launchedAt, deadline);
  // A published dev run's branch is deleted by the release workflow; a failed one's is not.
  if (outcome.kind === 'failed' && from.branch) launcher.git.discard(from.branch);
  return outcome;
}

/** This run's release: its own tag, or the partial one a deadline leaves, published since launch. */
function find(releases: Release[], tag: string, launchedAt: number): Release | undefined {
  return releases.find(
    (release) =>
      !release.draft &&
      release.published_at !== null &&
      Date.parse(release.published_at) >= launchedAt &&
      (release.tag_name === tag || release.tag_name.startsWith(`${tag}-partial-`)),
  );
}

const POLL_MS = 30_000;
// Past the deadline, the pod has had time to terminate itself and the reaper to run.
const GRACE_MS = 5 * MINUTE;
// GitHub's release list can lag a release just published, as it did during an incident: a run
// whose pod has gone is failed only once its release has stayed missing this long.
const LISTING_LAG_MS = 3 * MINUTE;

async function wait(
  launcher: Launcher,
  pod: Pod,
  tag: string,
  launchedAt: number,
  deadline: number,
): Promise<Outcome> {
  const failed = (reason: string, end = launcher.now()): Outcome => ({
    kind: 'failed',
    tag,
    reason,
    costUsd: (pod.cost * (end - launchedAt)) / 3_600_000,
  });
  for (;;) {
    await launcher.sleep(POLL_MS);
    try {
      const current = await launcher.runpod.pod(pod.id);
      if (!current || current.status === 'TERMINATED') break;
    } catch (error) {
      // A passing API failure must not end the watch, which is what terminates an overrun.
      launcher.log(`Still waiting: ${(error as Error).message}`);
    }
    if (launcher.now() > deadline + GRACE_MS) {
      await launcher.runpod.terminate(pod.id);
      return failed(`pod ${pod.id} overran its deadline; terminated`);
    }
  }
  // The pod is gone, so nothing more can bill, and the cost ends here.
  const goneAt = launcher.now();
  try {
    const release = await releaseOf(launcher, tag, launchedAt);
    if (!release) return failed(`pod ${pod.id} ended without publishing`, goneAt);
    launcher.log(`Published ${release.html_url}`);
    return { kind: 'published', tag: release.tag_name, release };
  } catch (error) {
    return failed(
      `pod ${pod.id} ended; its release cannot be read: ${(error as Error).message}`,
      goneAt,
    );
  }
}

/**
 * The run's release, read until it has stayed missing for `LISTING_LAG_MS`, since GitHub's list
 * can lag a release just published. An unreadable list ends the search at once.
 */
async function releaseOf(
  launcher: Launcher,
  tag: string,
  launchedAt: number,
): Promise<Release | undefined> {
  const since = launcher.now();
  for (;;) {
    const release = find(await launcher.github.releases(), tag, launchedAt);
    if (release || launcher.now() - since >= LISTING_LAG_MS) return release;
    await launcher.sleep(POLL_MS);
  }
}
