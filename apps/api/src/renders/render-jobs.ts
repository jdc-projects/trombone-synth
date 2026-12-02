import { createHash, randomUUID } from 'node:crypto';

import { Logger } from '@nestjs/common';
import type { InferenceRequest, RenderJob, RenderStatus, VoiceId } from '@trombone-synth/contracts';
import type { Valkey } from 'iovalkey';

import type { Endpoint, EndpointJob } from './endpoint.client.ts';
import type { RenderStore } from './render-store.ts';

/** Limits on what renders may cost: docs/specs/architecture/api.md#limits-and-protection. */
export const LIMITS = {
  /** Endpoint jobs one client may start a minute; shared and kept renders are free. */
  perClientPerMinute: 6,
  /** Endpoint jobs a UTC day, whoever asks, which bounds serving spend. */
  perDay: 100,
  /** A job still queued after this long has no worker coming, and is cancelled. */
  queuedMs: 10 * 60_000,
  /** Past its queue limit and the endpoint's own execution limit, a job cannot still be running. */
  lostMs: 13 * 60_000,
  /** How long a job can be asked about, unless its audio is kept in storage. */
  keepMs: 30 * 60_000,
  /** How long a job whose audio is kept in storage can be asked about. */
  doneMs: 24 * 3_600_000,
  /** Runpod is asked about one job at most this often. */
  pollMs: 1000,
  /** The longest a status request waits on Runpod before answering with what is known. */
  answerMs: 2000,
};

/** Past this, a replica that died while asking Runpod about a job no longer holds it. */
const POLL_LOCK_MS = 200_000;

export type Refusal = 'rate' | 'daily' | 'unavailable';

export class RenderRefusal extends Error {
  readonly reason: Refusal;

  constructor(reason: Refusal, message: string) {
    super(message);
    this.reason = reason;
  }
}

export interface RenderEvents {
  started(voice: VoiceId): void;
  cached(voice: VoiceId): void;
  /** A job found no worker ready, so waits for one to start cold. */
  coldStart(voice: VoiceId): void;
  finished(voice: VoiceId, outcome: 'completed' | 'failed', job: EndpointJob | undefined): void;
  refused(reason: Refusal): void;
}

interface Job {
  id: string;
  voice: VoiceId;
  /** The release rendering it; the worker's own answer replaces the API's expectation. */
  version: string;
  /** Of the renderer, voice, variant and curves: the render's name in storage, under its release. */
  hash: string;
  createdAt: number;
  status: RenderStatus;
  endpointId?: string;
  error?: string;
  polledAt: number;
  cold?: boolean;
  /** Where a completed job's audio is: in storage, or held in Valkey while storage is down. */
  audio?: 'stored' | 'held';
}

const finished = (job: Job) => job.status === 'completed' || job.status === 'failed';

// The SDK reports an exception as JSON with a traceback, which is for the logs, not the page.
function shown(error: string | undefined): string {
  return error && !error.trimStart().startsWith('{') ? error : 'The render failed.';
}

/**
 * Shares a render already asked for, or takes a client's and the day's allowance and records the
 * new job, at once: Valkey runs a script alone, so replicas cannot all pass the limits or all
 * start the same render.
 */
const START = `
local existing = redis.call('GET', KEYS[1])
if existing then
  local job = redis.call('GET', ARGV[1] .. existing)
  if job and cjson.decode(job).status ~= 'failed' then return {'existing', job} end
end
local now = tonumber(ARGV[3])
redis.call('ZREMRANGEBYSCORE', KEYS[2], '-inf', now - 60000)
if redis.call('ZCARD', KEYS[2]) >= tonumber(ARGV[4]) then return {'refused', 'rate'} end
if tonumber(redis.call('GET', KEYS[3]) or '0') >= tonumber(ARGV[5]) then
  return {'refused', 'daily'}
end
redis.call('ZADD', KEYS[2], now, ARGV[2])
redis.call('PEXPIRE', KEYS[2], 60000)
redis.call('INCR', KEYS[3])
redis.call('EXPIRE', KEYS[3], 172800)
redis.call('SET', KEYS[4], ARGV[6], 'PX', ARGV[7])
redis.call('SET', KEYS[1], ARGV[2], 'PX', ARGV[7])
return {'started', ARGV[6]}
`;

/** Gives back what START took, for a job the endpoint would not run. */
const UNDO = `
redis.call('ZREM', KEYS[1], ARGV[1])
redis.call('DECR', KEYS[2])
redis.call('DEL', KEYS[3])
if redis.call('GET', KEYS[4]) == ARGV[1] then redis.call('DEL', KEYS[4]) end
`;

export interface RenderJobsOptions {
  endpoint: Endpoint;
  events: RenderEvents;
  /** Jobs and the limits, shared by every replica. */
  valkey: Valkey;
  /** Where finished renders are kept for good; without it they are held a while in Valkey. */
  store?: RenderStore;
  /**
   * What renders: the worker image, by digest. Inference code can change without a new model, so
   * it is part of a render's name too.
   */
  renderer?: string;
  now?: () => number;
  /** Before every key, so tests can share one Valkey. */
  prefix?: string;
}

/**
 * Render jobs on the Runpod endpoint, shared by every API replica through Valkey. A render kept
 * in storage is served without a job on the endpoint; otherwise one job per distinct render: a
 * repeat shares the job, running or finished, so it is never paid for twice.
 */
export class RenderJobs {
  private readonly endpoint: Endpoint;
  private readonly events: RenderEvents;
  private readonly valkey: Valkey;
  private readonly store: RenderStore | undefined;
  private readonly renderer: string;
  private readonly now: () => number;
  private readonly prefix: string;
  /** Status requests waiting on Runpod from this replica, by job. */
  private readonly polling = new Map<string, Promise<void>>();
  private readonly logger = new Logger('RenderJobs');

  constructor(options: RenderJobsOptions) {
    this.endpoint = options.endpoint;
    this.events = options.events;
    this.valkey = options.valkey;
    this.store = options.store;
    this.renderer = options.renderer ?? '';
    this.now = options.now ?? Date.now;
    this.prefix = options.prefix ?? '';
  }

  /** Starts rendering `input` with model `version`, or serves or shares the same render. */
  async start(input: InferenceRequest, version: string, client: string): Promise<RenderJob> {
    const hash = createHash('sha256')
      .update(
        JSON.stringify([
          this.renderer,
          input.voice,
          input.variant ?? 'default',
          input.f0Hz,
          input.loudnessDb,
        ]),
      )
      .digest('hex');
    const job: Job = {
      id: randomUUID(),
      voice: input.voice,
      version,
      hash,
      createdAt: this.now(),
      status: 'queued',
      polledAt: 0,
    };

    if (await this.store?.has(version, hash)) {
      // One record per kept render, however often it is asked for: these requests take nothing
      // from the limits, so they must not be able to fill Valkey either.
      const id = `kept-${createHash('sha256').update(`${version}/${hash}`).digest('hex').slice(0, 32)}`;
      const kept: Job = { ...job, id, status: 'completed', audio: 'stored' };
      await this.shared(() =>
        this.valkey.set(this.key('job', id), JSON.stringify(kept), 'PX', LIMITS.doneMs, 'NX'),
      );
      this.events.cached(input.voice);
      return this.view(kept);
    }

    const answer = await this.shared(
      () =>
        this.valkey.eval(
          START,
          4,
          this.key('render', `${version}:${hash}`),
          this.key('rate', client),
          this.key('day', new Date(job.createdAt).toISOString().slice(0, 10)),
          this.key('job', job.id),
          this.key('job', ''),
          job.id,
          job.createdAt,
          LIMITS.perClientPerMinute,
          LIMITS.perDay,
          JSON.stringify(job),
          LIMITS.keepMs,
        ) as Promise<[string, string]>,
    );
    const [outcome, detail] = answer;
    if (outcome === 'existing') {
      const existing = JSON.parse(detail) as Job;
      if (existing.status === 'completed') this.events.cached(input.voice);
      return this.view(existing);
    }
    if (outcome === 'refused') throw this.refusal(detail as Refusal);

    try {
      job.endpointId = await this.endpoint.run(input);
    } catch (error) {
      await this.shared(() =>
        this.valkey.eval(
          UNDO,
          4,
          this.key('rate', client),
          this.key('day', new Date(job.createdAt).toISOString().slice(0, 10)),
          this.key('job', job.id),
          this.key('render', `${version}:${hash}`),
          job.id,
        ),
      );
      throw error;
    }
    await this.save(job);
    this.events.started(input.voice);
    return this.view(job);
  }

  /**
   * The job's progress, asking Runpod when it is still under way; undefined if unknown. Only the
   * request that asks waits for the answer, and not for long: others answer at once with what is
   * known, and a slow answer (the SDK's local server renders inside it) lands on a later request.
   * Whichever replica is asked follows the job, one at a time.
   */
  async status(id: string): Promise<RenderJob | undefined> {
    const job = await this.load(id);
    if (!job) return undefined;
    if (finished(job) || this.polling.has(id)) return this.view(job);

    const polling = this.poll(id)
      .catch((error: unknown) => {
        this.logger.warn(`Render ${id} could not be followed: ${String(error)}`);
      })
      .finally(() => {
        this.polling.delete(id);
      });
    this.polling.set(id, polling);
    let timer: NodeJS.Timeout | undefined;
    const enough = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, LIMITS.answerMs);
    });
    await Promise.race([polling, enough]).finally(() => {
      clearTimeout(timer);
    });
    return this.view((await this.load(id)) ?? job);
  }

  /** The FLAC of a completed job; undefined if there is none. */
  async audio(id: string): Promise<Buffer | undefined> {
    const job = await this.load(id);
    if (job?.status !== 'completed') return undefined;
    if (job.audio === 'stored') return this.store?.get(job.version, job.hash);
    return (await this.shared(() => this.valkey.getBuffer(this.key('audio', id)))) ?? undefined;
  }

  private key(kind: string, id: string): string {
    return `${this.prefix}${kind}:${id}`;
  }

  /** Runs a Valkey command; without Valkey no limit can be counted, so nothing renders. */
  private async shared<T>(command: () => Promise<T>): Promise<T> {
    try {
      return await command();
    } catch (error) {
      this.logger.warn(`Valkey could not be reached: ${String(error)}`);
      throw this.refusal('unavailable');
    }
  }

  private refusal(reason: Refusal): RenderRefusal {
    this.events.refused(reason);
    const messages: Record<Refusal, string> = {
      rate: 'Too many renders: wait a minute and try again.',
      daily: 'Today’s render allowance is used up: try again tomorrow.',
      unavailable: 'Rendering is unavailable just now: try again shortly.',
    };
    return new RenderRefusal(reason, messages[reason]);
  }

  /** The job, unless it is unknown or has been kept as long as it may be. */
  private async load(id: string): Promise<Job | undefined> {
    const stored = await this.shared(() => this.valkey.get(this.key('job', id)));
    if (!stored) return undefined;
    const job = JSON.parse(stored) as Job;
    const kept = job.audio === 'stored' ? LIMITS.doneMs : LIMITS.keepMs;
    return this.now() - job.createdAt > kept ? undefined : job;
  }

  private async save(job: Job): Promise<void> {
    const kept = job.audio === 'stored' ? LIMITS.doneMs : LIMITS.keepMs;
    await this.shared(() =>
      this.valkey.set(this.key('job', job.id), JSON.stringify(job), 'PX', kept),
    );
  }

  /** Asks Runpod about the job, unless another request is, or did within the last second. */
  private async poll(id: string): Promise<void> {
    const lock = this.key('poll', id);
    if ((await this.valkey.set(lock, '1', 'PX', POLL_LOCK_MS, 'NX')) !== 'OK') return;
    try {
      // Read again under the lock: another replica may have just asked.
      const job = await this.load(id);
      const now = this.now();
      if (!job || finished(job) || now - job.polledAt < LIMITS.pollMs || !job.endpointId) return;
      job.polledAt = now;
      await this.follow(job, job.endpointId, now);
      await this.save(job);
    } finally {
      await this.valkey.del(lock);
    }
  }

  private async follow(job: Job, endpointId: string, now: number): Promise<void> {
    let answer: EndpointJob | undefined;
    try {
      answer = await this.endpoint.status(endpointId);
    } catch (error) {
      // A passing failure is asked again; one that outlasts any render ends the job.
      if (now - job.createdAt > LIMITS.lostMs) {
        this.fail(job, 'The render could not be followed.', undefined, String(error));
      }
      return;
    }
    if (!answer) {
      this.fail(job, 'The render was lost.', undefined);
      return;
    }
    switch (answer.status) {
      case 'COMPLETED':
        await this.complete(job, answer);
        return;
      case 'IN_PROGRESS':
        job.status = 'running';
        return;
      case 'IN_QUEUE':
        await this.queued(job, endpointId);
        return;
      default:
        this.fail(job, 'The render failed.', answer, answer.error);
    }
  }

  private async queued(job: Job, endpointId: string): Promise<void> {
    if (this.now() - job.createdAt > LIMITS.queuedMs) {
      await this.endpoint.cancel(endpointId).catch(() => undefined);
      this.fail(job, 'No worker became available in time.', undefined);
      return;
    }
    // Queued with no worker ready means one is starting cold, which the page explains.
    const cold = await this.noWorkerReady();
    job.status = cold ? 'starting' : 'queued';
    if (cold && !job.cold) {
      job.cold = true;
      this.events.coldStart(job.voice);
    }
  }

  private async noWorkerReady(): Promise<boolean> {
    const health = await this.endpoint.health().catch(() => undefined);
    if (!health) return false;
    const { idle = 0, ready = 0, running = 0 } = health.workers;
    return idle + ready + running === 0;
  }

  private async complete(job: Job, answer: EndpointJob): Promise<void> {
    const encoded = answer.output?.audioFlacBase64;
    if (!encoded) {
      // The handler's own errors explain a request it refused; anything else is the SDK's.
      this.fail(job, shown(answer.output?.error), answer, answer.output?.error);
      return;
    }
    const audio = Buffer.from(encoded, 'base64');
    if (answer.output?.modelVersion) job.version = answer.output.modelVersion;
    // Storage being down costs the render's keeping, never the render.
    if (await this.store?.put(job.version, job.hash, audio)) {
      job.audio = 'stored';
    } else {
      job.audio = 'held';
      await this.valkey.set(this.key('audio', job.id), audio, 'PX', LIMITS.keepMs);
    }
    job.status = 'completed';
    this.events.finished(job.voice, 'completed', answer);
  }

  private fail(job: Job, error: string, answer: EndpointJob | undefined, detail?: string): void {
    job.status = 'failed';
    job.error = error;
    if (detail) this.logger.warn(`Render ${job.id} failed: ${detail}`);
    this.events.finished(job.voice, 'failed', answer);
  }

  private view(job: Job): RenderJob {
    return {
      id: job.id,
      status: job.status,
      elapsedSeconds: Math.round((this.now() - job.createdAt) / 100) / 10,
      ...(job.error ? { error: job.error } : {}),
      ...(job.status === 'completed' ? { modelVersion: job.version } : {}),
    };
  }
}
