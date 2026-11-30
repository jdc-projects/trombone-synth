/**
 * Launching a training pod safely: docs/specs/architecture/training.md. Everything with side
 * effects arrives in `Launcher`, so the rules can be tested against fakes.
 */
import type { GitHub, Release } from '../github.ts';
import { RunpodError, secretReference, type Pod, type Runpod } from '../runpod.ts';

export type Model = 'professional' | 'mine';
export type Trigger = 'local' | 'actions';

/** Every project pod's name starts with this, so the reaper and the metrics can find them. */
export const POD_PREFIX = 'trombone-synth-train-';
/** Training refuses to start below this balance in USD (docs/specs/operations/budget.md). */
export const BALANCE_FLOOR = 150;
// The stock image whose CUDA and PyTorch match the locked build; Runpod hosts often cache it.
export const IMAGE =
  'runpod/pytorch:2.2.0-cu1320-torch2150-ubuntu2404@sha256:be2b1487f7e8bf5f9d5c1f8cabbf62538d69e14093378ccc89febfc5ff678e65';
export const MIN_CUDA = '13.2';
export const SECRETS = {
  release: 'trombone-synth-release-token',
  terminate: 'trombone-synth-training-key',
} as const;

const MINUTE = 60_000;

/** How each kind of run is placed and bounded. */
export const KINDS = {
  smoke: {
    // The cheapest GPUs first: a smoke run proves the path, not the model.
    gpus: ['NVIDIA RTX A4000', 'NVIDIA RTX A4500', 'NVIDIA RTX A5000', 'NVIDIA GeForce RTX 3090'],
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

export interface Git {
  /** Paths with uncommitted changes, untracked files included. */
  changes(): string[];
  /** Whether HEAD is on the remote. */
  pushed(): boolean;
  head(): string;
  /** Commits the working tree on top of HEAD and pushes it to a temporary branch. */
  snapshot(): { commit: string; branch: string };
}

export interface Launcher {
  runpod: Runpod;
  github: GitHub;
  git: Git;
  /** The release tag a run would publish, from the model's own code (`--tag`). */
  tag(model: Model, smoke: boolean): string;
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
  smoke: boolean;
  dev: boolean;
  wait: boolean;
  trigger: Trigger;
}

export type Outcome =
  | { kind: 'exists'; tag: string }
  | { kind: 'launched'; tag: string; pod: Pod }
  | { kind: 'published'; tag: string; release: Release }
  | { kind: 'failed'; tag: string; reason: string };

export class Refusal extends Error {}

export function podName(model: Model, smoke: boolean): string {
  return `${POD_PREFIX}${model}${smoke ? '-smoke' : ''}`;
}

async function create(launcher: Launcher, gpus: readonly string[], body: (gpu: string) => object) {
  let last = '';
  for (const gpu of gpus) {
    try {
      return await launcher.runpod.createPod(body(gpu) as Parameters<Runpod['createPod']>[0]);
    } catch (error) {
      // 400 is also how Runpod reports no capacity, so the next GPU may still place.
      if (!(error instanceof RunpodError) || error.status !== 400) throw error;
      last = error.message;
      launcher.log(`${gpu}: ${last}`);
    }
  }
  throw new Refusal(`No GPU could be placed. Last answer: ${last}`);
}

/** Checks every rule, then starts the pod; with `wait`, also waits for its release. */
export async function launch(launcher: Launcher, request: Request): Promise<Outcome> {
  const { model, smoke, dev } = request;
  const kind = smoke ? KINDS.smoke : KINDS.full;

  let commit: string;
  let suffix = '';
  if (dev) {
    const snapshot = launcher.git.snapshot();
    commit = snapshot.commit;
    suffix = `-dev-${commit.slice(0, 7)}`;
    launcher.log(`Pushed the working tree to ${snapshot.branch}`);
  } else {
    const changes = launcher.git.changes();
    if (changes.length > 0) {
      throw new Refusal(`Commit or stash first (or use --dev): ${changes.join(', ')}`);
    }
    if (!launcher.git.pushed()) throw new Refusal('Push this commit first (or use --dev)');
    commit = launcher.git.head();
  }

  const balance = await launcher.runpod.balance();
  if (balance < BALANCE_FLOOR) {
    throw new Refusal(
      `The balance is $${balance.toFixed(2)}, below the $${BALANCE_FLOOR.toString()} floor`,
    );
  }
  launcher.log(`Balance $${balance.toFixed(2)}`);

  const tag = launcher.tag(model, smoke) + suffix;
  // A full run with the same code, config and data has nothing new to learn. Smoke and dev runs
  // prove the path and replace their last release, so they always run.
  if (!smoke && !dev && (await launcher.github.release(tag))) {
    launcher.log(`${tag} is already published; nothing to do`);
    return { kind: 'exists', tag };
  }

  const name = podName(model, smoke);
  const running = (await launcher.runpod.pods()).filter(
    (pod) => pod.name === name && pod.status !== 'TERMINATED',
  );
  if (running.length > 0) {
    throw new Refusal(`${name} is already running (${running.map((pod) => pod.id).join(', ')})`);
  }

  // Secrets, so the pod's readable environment shows placeholders and never the values.
  await launcher.runpod.putSecret(SECRETS.release, launcher.releaseToken);
  await launcher.runpod.putSecret(SECRETS.terminate, launcher.trainingKey);

  const launchedAt = launcher.now();
  const deadline = launchedAt + kind.deadlineMs;
  const seconds = (ms: number) => Math.floor(ms / 1000).toString();
  const pod = await create(launcher, kind.gpus, (gpu) => ({
    name,
    image: IMAGE,
    gpu: { id: gpu, count: 1, minCudaVersion: MIN_CUDA },
    cloud: 'SECURE',
    disk: 40,
    mounts: { persistent: { size: 10, path: '/state' } },
    env: {
      TROMBONE_DEADLINE: seconds(deadline),
      TROMBONE_STOP_AT: seconds(deadline - kind.reserveMs),
      TROMBONE_LAUNCHED_AT: seconds(launchedAt),
      TROMBONE_MODEL: model,
      TROMBONE_SMOKE: smoke ? '1' : '0',
      TROMBONE_SUFFIX: suffix,
      TROMBONE_TRIGGER: request.trigger,
      TROMBONE_COMMIT: commit,
      TROMBONE_REPOSITORY: launcher.repository,
      RELEASE_GITHUB_TOKEN: secretReference(SECRETS.release),
      TROMBONE_TERMINATE_KEY: secretReference(SECRETS.terminate),
    },
    entrypoint: ['bash', '-c'],
    cmd: [launcher.bootstrap],
  }));
  launcher.log(
    `Started pod ${pod.id} on ${pod.gpu?.id ?? 'a GPU'} at $${pod.cost.toString()}/h; ` +
      `it terminates itself by ${new Date(deadline).toISOString()}`,
  );
  if (!request.wait) return { kind: 'launched', tag, pod };
  return wait(launcher, pod, tag, deadline);
}

/** A release for `tag`: the run's own, or the partial one a deadline leaves. */
function find(releases: Release[], tag: string): Release | undefined {
  return releases.find(
    (release) =>
      !release.draft &&
      (release.tag_name === tag || release.tag_name.startsWith(`${tag}-partial-`)),
  );
}

const POLL_MS = 30_000;
// Past the deadline, the pod has had time to terminate itself and the reaper to run.
const GRACE_MS = 5 * MINUTE;

async function wait(launcher: Launcher, pod: Pod, tag: string, deadline: number): Promise<Outcome> {
  for (;;) {
    await launcher.sleep(POLL_MS);
    const current = await launcher.runpod.pod(pod.id);
    const gone = !current || current.status === 'TERMINATED';
    if (gone) {
      const release = find(await launcher.github.releases(), tag);
      if (release) {
        launcher.log(`Published ${release.html_url}`);
        return { kind: 'published', tag: release.tag_name, release };
      }
      return { kind: 'failed', tag, reason: `pod ${pod.id} ended without publishing` };
    }
    if (launcher.now() > deadline + GRACE_MS) {
      await launcher.runpod.terminate(pod.id);
      return { kind: 'failed', tag, reason: `pod ${pod.id} overran its deadline; terminated` };
    }
  }
}
