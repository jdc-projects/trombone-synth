import { describe, expect, it } from 'vitest';

import type { GitHub, Release } from '../github.ts';
import { RunpodError, type CreatePod, type Pod, type Runpod } from '../runpod.ts';
import {
  BALANCE_FLOOR,
  FULL_DEADLINE_MS,
  KINDS,
  launch,
  podName,
  Refusal,
  SECRETS,
  type Launcher,
  type Request,
} from './launch.ts';

const NOW = Date.parse('2026-11-30T10:00:00Z');
const TAG = 'model-professional-0123456789abcdef';

function pod(overrides: Partial<Pod> = {}): Pod {
  return {
    id: 'pod1',
    name: podName('professional', 'default', false),
    status: 'RUNNING',
    cost: 0.69,
    createdAt: new Date(NOW).toISOString(),
    gpu: { id: 'NVIDIA GeForce RTX 4090', count: 1 },
    ...overrides,
  };
}

function release(tag = TAG, publishedAt = NOW + 60_000): Release {
  return {
    published_at: new Date(publishedAt).toISOString(),
    tag_name: tag,
    prerelease: false,
    draft: false,
    html_url: `https://github.com/r/${tag}`,
    assets: [],
  };
}

interface Fake {
  launcher: Launcher;
  created: CreatePod[];
  secrets: Map<string, string>;
  terminated: string[];
  lines: string[];
  discarded: string[];
}

function fake(
  options: {
    balance?: number;
    changes?: string[];
    pushed?: boolean;
    existing?: Release;
    pods?: Pod[];
    capacity?: string[];
    /** Thrown by successive creates before one succeeds. */
    createErrors?: Error[];
    /** Pods listed once a create has failed, as when Runpod made the pod but the answer was lost. */
    podsAfterFailure?: Pod[];
    /** Errors thrown by successive polls before they answer. */
    pollErrors?: Error[];
    /** What the pod looks like on each poll; undefined once it has gone. */
    polls?: (Pod | undefined)[];
    published?: Release[];
    /** What successive reads of the release list answer, before `published` takes over. */
    listings?: Release[][];
    releaseReadable?: boolean;
  } = {},
): Fake {
  const created: CreatePod[] = [];
  const secrets = new Map<string, string>();
  const terminated: string[] = [];
  const lines: string[] = [];
  const discarded: string[] = [];
  const polls = [...(options.polls ?? [undefined])];
  const createErrors = [...(options.createErrors ?? [])];
  const pollErrors = [...(options.pollErrors ?? [])];
  const listings = [...(options.listings ?? [])];
  let createFailed = false;
  let now = NOW;
  const runpod: Runpod = {
    endpoints: () => Promise.reject(new Error('training never lists workers')),
    stopEndpoint: () => Promise.resolve(),
    balance: () => Promise.resolve(options.balance ?? 200),
    pods: () =>
      Promise.resolve(
        createFailed && options.podsAfterFailure ? options.podsAfterFailure : (options.pods ?? []),
      ),
    pod: () => {
      const error = pollErrors.shift();
      if (error) return Promise.reject(error);
      return Promise.resolve(polls.length > 1 ? polls.shift() : polls[0]);
    },
    createPod: (body) => {
      const error = createErrors.shift();
      if (error) {
        createFailed = true;
        return Promise.reject(error);
      }
      if (!(options.capacity ?? [body.gpu.id]).includes(body.gpu.id)) {
        return Promise.reject(new RunpodError(400, 'no capacity'));
      }
      created.push(body);
      return Promise.resolve(pod({ gpu: { id: body.gpu.id, count: 1 } }));
    },
    terminate: (id) => {
      terminated.push(id);
      return Promise.resolve();
    },
    putSecret: (name, value) => {
      secrets.set(name, value);
      return Promise.resolve();
    },
  };
  const github: GitHub = {
    release: (tag) =>
      Promise.resolve(options.existing?.tag_name === tag ? options.existing : undefined),
    releases: () => Promise.resolve(listings.shift() ?? options.published ?? []),
    asset: () => Promise.resolve(Buffer.from('')),
    readable: () => Promise.resolve(options.releaseReadable ?? true),
  };
  const launcher: Launcher = {
    runpod,
    github,
    releaseGitHub: github,
    git: {
      changes: () => options.changes ?? [],
      pushed: () => options.pushed ?? true,
      head: () => 'c'.repeat(40),
      snapshot: () => ({ commit: 'd'.repeat(40), branch: 'train/dev-ddddddd' }),
      discard: (branch) => discarded.push(branch),
    },
    tag: (_, variant, smoke) =>
      (variant === 'default' ? TAG : TAG.replace('professional', `professional-${variant}`)) +
      (smoke ? '-smoke' : ''),
    bootstrap: 'echo bootstrap',
    repository: 'owner/repo',
    releaseToken: 'RELEASE-VALUE',
    trainingKey: 'TRAINING-VALUE',
    now: () => now,
    sleep: (ms) => {
      now += ms;
      return Promise.resolve();
    },
    log: (line) => lines.push(line),
  };
  return { launcher, created, secrets, terminated, lines, discarded };
}

const FULL: Request = {
  model: 'professional',
  variant: 'default',
  smoke: false,
  dev: false,
  wait: false,
  trigger: 'local',
};

describe('launch', () => {
  it('starts a full run with an absolute deadline, secrets by reference and a restart guard', async () => {
    const run = fake();
    const outcome = await launch(run.launcher, FULL);

    expect(outcome).toMatchObject({ kind: 'launched', tag: TAG });
    const [body] = run.created;
    expect(body?.name).toBe('trombone-synth-train-professional');
    expect(body?.cloud).toBe('SECURE');
    expect(body?.image).toMatch(/@sha256:[0-9a-f]{64}$/);
    expect(body?.env.TROMBONE_DEADLINE).toBe(String((NOW + KINDS.full.deadlineMs) / 1000));
    expect(body?.env.TROMBONE_STOP_AT).toBe(
      String((NOW + KINDS.full.deadlineMs - KINDS.full.reserveMs) / 1000),
    );
    expect(body?.env.TROMBONE_COMMIT).toBe('c'.repeat(40));
    expect(body?.env.RELEASE_GITHUB_TOKEN).toBe(`{{ RUNPOD_SECRET_${SECRETS.release} }}`);
    expect(JSON.stringify(body)).not.toContain('RELEASE-VALUE');
    expect(JSON.stringify(body)).not.toContain('TRAINING-VALUE');
    expect(body?.mounts.persistent.path).toBe('/state');
    expect(body?.cmd).toEqual(['echo bootstrap']);
    expect(run.secrets.get(SECRETS.release)).toBe('RELEASE-VALUE');
    expect(run.secrets.get(SECRETS.terminate)).toBe('TRAINING-VALUE');
  });

  it('gives a smoke run a cheap GPU and its own short deadline', async () => {
    const run = fake();
    await launch(run.launcher, { ...FULL, smoke: true });

    const [body] = run.created;
    expect(body?.gpu.id).toBe(KINDS.smoke.gpus[0]);
    expect(body?.name).toBe('trombone-synth-train-professional-smoke');
    expect(body?.env.TROMBONE_SMOKE).toBe('1');
    expect(body?.env.TROMBONE_DEADLINE).toBe(String((NOW + 20 * 60_000) / 1000));
  });

  it('names a variant’s pod and tag after it, and sizes its deadline to it', async () => {
    const run = fake();
    const outcome = await launch(run.launcher, { ...FULL, variant: 'larger-longer' });

    expect(outcome.tag).toBe('model-professional-larger-longer-0123456789abcdef');
    const [body] = run.created;
    expect(body?.name).toBe('trombone-synth-train-professional-larger-longer');
    expect(body?.env.TROMBONE_VARIANT).toBe('larger-longer');
    expect(body?.env.TROMBONE_DEADLINE).toBe(
      String((NOW + FULL_DEADLINE_MS['larger-longer']) / 1000),
    );
    expect(FULL_DEADLINE_MS['larger-longer']).toBeGreaterThan(KINDS.full.deadlineMs);
  });

  it('keeps a variant’s smoke run short', async () => {
    const run = fake();
    await launch(run.launcher, { ...FULL, variant: 'larger-longer', smoke: true });

    expect(run.created[0]?.env.TROMBONE_DEADLINE).toBe(
      String((NOW + KINDS.smoke.deadlineMs) / 1000),
    );
  });

  it('trains variants of one model side by side', async () => {
    const run = fake({ pods: [pod()] });

    expect((await launch(run.launcher, { ...FULL, variant: 'longer' })).kind).toBe('launched');
  });

  it('refuses a tree with uncommitted changes', async () => {
    const run = fake({ changes: [' M apps/model/configs/professional.toml'] });

    await expect(launch(run.launcher, FULL)).rejects.toThrow(/Commit or stash first/);
    expect(run.created).toEqual([]);
  });

  it('refuses a commit that has not been pushed', async () => {
    const run = fake({ pushed: false });

    await expect(launch(run.launcher, FULL)).rejects.toThrow(/Push this commit/);
  });

  it('snapshots the tree for --dev and tags the run as a dev run', async () => {
    const run = fake({ changes: [' M x'], pushed: false });
    const outcome = await launch(run.launcher, { ...FULL, dev: true });

    expect(outcome.tag).toBe(`${TAG}-dev-ddddddd`);
    expect(run.created[0]?.env.TROMBONE_COMMIT).toBe('d'.repeat(40));
    expect(run.created[0]?.env.TROMBONE_SUFFIX).toBe('-dev-ddddddd');
  });

  it('refuses below the balance floor', async () => {
    const run = fake({ balance: BALANCE_FLOOR - 0.01 });

    await expect(launch(run.launcher, FULL)).rejects.toThrow(Refusal);
    expect(run.created).toEqual([]);
    expect(run.secrets.size).toBe(0);
  });

  it('does nothing when a release with the same hashes exists', async () => {
    const run = fake({ existing: release() });

    expect(await launch(run.launcher, FULL)).toEqual({ kind: 'exists', tag: TAG });
    expect(run.created).toEqual([]);
  });

  it('runs a smoke run again even when its release exists', async () => {
    const run = fake({ existing: release(`${TAG}-smoke`) });

    expect((await launch(run.launcher, { ...FULL, smoke: true })).kind).toBe('launched');
  });

  it('refuses while the same model is already training', async () => {
    const run = fake({ pods: [pod()] });

    await expect(launch(run.launcher, FULL)).rejects.toThrow(/already running/);
  });

  it('ignores terminated pods and other models', async () => {
    const run = fake({
      pods: [pod({ status: 'TERMINATED' }), pod({ name: podName('mine', 'default', false) })],
    });

    expect((await launch(run.launcher, FULL)).kind).toBe('launched');
  });

  it('moves down the GPU list when one has no capacity', async () => {
    const run = fake({ capacity: [KINDS.full.gpus[2]] });

    await launch(run.launcher, FULL);
    expect(run.created.map((body) => body.gpu.id)).toEqual([KINDS.full.gpus[2]]);
  });

  it('refuses when no GPU can be placed', async () => {
    const run = fake({ capacity: [] });

    await expect(launch(run.launcher, FULL)).rejects.toThrow(/No GPU could be placed/);
  });

  it('stops at once when Runpod refuses for another reason', async () => {
    const run = fake({ createErrors: [new RunpodError(402, 'Insufficient balance')] });

    await expect(launch(run.launcher, FULL)).rejects.toThrow(/402/);
  });

  it('waits for the pod to end and returns its release', async () => {
    const run = fake({ polls: [pod(), pod(), undefined], published: [release()] });
    const outcome = await launch(run.launcher, { ...FULL, wait: true });

    expect(outcome).toMatchObject({ kind: 'published', tag: TAG });
  });

  it('finds the partial release of a run stopped at its deadline', async () => {
    const partial = { ...release(`${TAG}-partial-1764496800`), prerelease: true };
    const run = fake({ polls: [undefined], published: [partial] });
    const outcome = await launch(run.launcher, { ...FULL, wait: true });

    expect(outcome).toMatchObject({ kind: 'published', tag: partial.tag_name });
  });

  it('fails when the pod ends without publishing', async () => {
    const run = fake({ polls: [pod({ status: 'TERMINATED' })] });
    const outcome = await launch(run.launcher, { ...FULL, wait: true });

    expect(outcome).toMatchObject({ kind: 'failed', reason: 'pod pod1 ended without publishing' });
  });

  it('finds a release the list shows only a while after the pod has gone', async () => {
    const run = fake({ polls: [undefined], listings: [[], [], []], published: [release()] });
    const outcome = await launch(run.launcher, { ...FULL, wait: true });

    expect(outcome).toMatchObject({ kind: 'published', tag: TAG });
  });

  it('terminates a pod that overruns its deadline', async () => {
    const run = fake({ polls: [pod()] });
    const outcome = await launch(run.launcher, { ...FULL, smoke: true, wait: true });

    expect(outcome.kind).toBe('failed');
    expect(run.terminated).toEqual(['pod1']);
  });

  it('ignores an older release with the same tag', async () => {
    const run = fake({ polls: [undefined], published: [release(`${TAG}-smoke`, NOW - 60_000)] });
    const outcome = await launch(run.launcher, { ...FULL, smoke: true, wait: true });

    expect(outcome).toMatchObject({ kind: 'failed', reason: 'pod pod1 ended without publishing' });
  });

  it('finds the partial release of a dev run', async () => {
    const partial = release(`${TAG}-dev-ddddddd-partial-1764496800`);
    const run = fake({ polls: [undefined], published: [partial] });
    const outcome = await launch(run.launcher, { ...FULL, dev: true, wait: true });

    expect(outcome).toMatchObject({ kind: 'published', tag: partial.tag_name });
  });

  it('estimates what a failed run cost', async () => {
    const run = fake({ polls: [pod(), undefined] });
    const outcome = await launch(run.launcher, { ...FULL, wait: true });

    expect(outcome.kind === 'failed' && outcome.costUsd).toBeCloseTo((0.69 * 60_000) / 3_600_000);
  });

  it('keeps watching through a passing API failure', async () => {
    const run = fake({
      pollErrors: [new Error('socket hang up')],
      polls: [undefined],
      published: [release()],
    });

    expect((await launch(run.launcher, { ...FULL, wait: true })).kind).toBe('published');
    expect(run.lines).toContain('Still waiting: socket hang up');
  });

  it('moves to the next GPU when one is refused', async () => {
    const run = fake({ createErrors: [new RunpodError(403, 'no access to this pool')] });

    await launch(run.launcher, FULL);
    expect(run.created.map((body) => body.gpu.id)).toEqual([KINDS.full.gpus[1]]);
  });

  it('retries a rate limit or server error on the same GPU', async () => {
    const run = fake({
      createErrors: [new RunpodError(429, 'slow down'), new RunpodError(503, 'busy')],
    });

    await launch(run.launcher, FULL);
    expect(run.created.map((body) => body.gpu.id)).toEqual([KINDS.full.gpus[0]]);
  });

  it('recovers a pod Runpod created although the answer was lost', async () => {
    const run = fake({
      createErrors: [new Error('timeout')],
      podsAfterFailure: [pod({ id: 'made' })],
    });
    const outcome = await launch(run.launcher, FULL);

    expect(outcome).toMatchObject({ kind: 'launched', pod: { id: 'made' } });
    expect(run.created).toEqual([]);
  });

  it('pushes no dev snapshot when a check refuses', async () => {
    let snapshots = 0;
    const run = fake({ balance: 10 });
    run.launcher.git.snapshot = () => {
      snapshots += 1;
      return { commit: 'd'.repeat(40), branch: 'b' };
    };

    await expect(launch(run.launcher, { ...FULL, dev: true })).rejects.toThrow(Refusal);
    expect(snapshots).toBe(0);
  });

  it('refuses before paying when the release token cannot see the repository', async () => {
    const run = fake({ releaseReadable: false });

    await expect(launch(run.launcher, FULL)).rejects.toThrow(/cannot see owner\/repo/);
    expect(run.created).toEqual([]);
    expect(run.secrets.size).toBe(0);
  });

  it('ends the wait when the pod is gone and its release cannot be read', async () => {
    const run = fake({ polls: [undefined] });
    run.launcher.github.releases = () => Promise.reject(new Error('GitHub answered 404'));
    const outcome = await launch(run.launcher, { ...FULL, wait: true });

    expect(outcome.kind === 'failed' && outcome.reason).toMatch(
      /cannot be read: GitHub answered 404/,
    );
    expect(run.terminated).toEqual([]);
  });

  it('deletes the snapshot branch of a failed dev run', async () => {
    const run = fake({ polls: [undefined] });
    await launch(run.launcher, { ...FULL, dev: true, wait: true });

    expect(run.discarded).toEqual(['train/dev-ddddddd']);
  });
});
