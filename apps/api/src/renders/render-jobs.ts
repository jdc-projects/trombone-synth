import { createHash, randomUUID } from 'node:crypto';

import { Logger } from '@nestjs/common';
import type { InferenceRequest, RenderJob, RenderStatus, VoiceId } from '@trombone-synth/contracts';
import type { Valkey } from 'iovalkey';

import type { Endpoint, EndpointJob } from './endpoint.client.ts';
import { renderHash } from './render-hash.ts';
import type { RenderStore } from './render-store.ts';

/** Limits on what renders may cost: docs/specs/architecture/api.md#limits-and-protection. */
export const LIMITS = {
  /** Endpoint jobs one client may start a minute; shared and kept renders are free. */
  perClientPerMinute: 6,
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

/**
 * A poll lock's lease, renewed while its poll runs: a replica that stops renewing it (shut down,
 * crashed, cut off from Valkey) holds up the render this long at most.
 */
const LEASE_MS = 10_000;
/** Renews a lock only while it holds the poll's token. */
const RENEW = `
if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('PEXPIRE', KEYS[1], ARGV[2]) end
return 0
`;
/**
 * Saves a poll's answer unless another poll's is the one to keep. A render another poll completed
 * stays as it is. A render completed is kept over anything else, as it was made and paid for. Any
 * other answer, a failure this replica may have concluded itself included, is kept only if no other
 * poll has had the job since this one read it: none holds its lock now, and
 * none saved it meanwhile (each stamps `polledAt`). One that took the lock after this poll's lease
 * lapsed (cut off from Valkey for longer) has overtaken it, and this answer may be out of date.
 */
const SAVE_HELD = `
local stored = redis.call('GET', KEYS[2])
local current = stored and cjson.decode(stored)
if current and current.status == 'completed' then return 0 end
if ARGV[5] ~= '1' then
  local held = redis.call('GET', KEYS[1])
  if held and held ~= ARGV[1] then return 0 end
  if current and current.polledAt ~= tonumber(ARGV[4]) then return 0 end
end
redis.call('SET', KEYS[2], ARGV[2], 'PX', ARGV[3])
return 1
`;
/** Deletes a lock only while it holds the poll's token, so no poll lets go of another's. */
const RELEASE = `
if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end
return 0
`;

/** How long Valkey keeps a job: a day once storage keeps its audio, as long as Valkey holds it if not. */
const kept = (job: Job) => (job.audio === 'stored' ? LIMITS.doneMs : LIMITS.keepMs);

/** A render's end, counted once it is saved, so an answer dropped is not counted. */
interface Finish {
  outcome: 'completed' | 'failed';
  answer: EndpointJob | undefined;
}

export type Refusal = 'rate' | 'unavailable';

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
  /** A render was kept in storage, but the record of kept renders could not be told. */
  unrecorded?(): void;
}

/** The record of which renders storage keeps (`KeptRenders`): told of each, and asked first. */
interface RenderRecord {
  record(tag: string, hash: string): Promise<void>;
  kept(tag: string, hashes: readonly string[]): Promise<Set<string>>;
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
  /** The job's id on the endpoint that took it. */
  endpointId?: string;
  /**
   * That endpoint: a deploy can move the API to another while the job runs. Jobs saved before it
   * was recorded are on this API's own.
   */
  endpointUrl?: string;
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
 * Shares a render already asked for, or takes a client's allowance and records the new job, at
 * once: Valkey runs a script alone, so replicas cannot all pass the limit or all start the same
 * render. A limit of 0 is none, for the app's own renders. The shebang has Valkey refuse it whole
 * when full, as it never evicts, rather than fail after its first writes.
 */
const START = `#!lua
local existing = redis.call('GET', KEYS[1])
if existing then
  local job = redis.call('GET', ARGV[1] .. existing)
  if job and cjson.decode(job).status ~= 'failed' then return {'existing', job} end
end
local now = tonumber(ARGV[3])
local limit = tonumber(ARGV[4])
if limit > 0 then
  redis.call('ZREMRANGEBYSCORE', KEYS[2], '-inf', now - 60000)
  if redis.call('ZCARD', KEYS[2]) >= limit then return {'refused', 'rate'} end
  redis.call('ZADD', KEYS[2], now, ARGV[2])
  redis.call('PEXPIRE', KEYS[2], 60000)
end
redis.call('SET', KEYS[3], ARGV[5], 'PX', ARGV[6])
redis.call('SET', KEYS[1], ARGV[2], 'PX', ARGV[6])
return {'started', ARGV[5]}
`;

/** Gives back what START took, for a job the endpoint would not run or that could not be saved. */
const UNDO = `
redis.call('ZREM', KEYS[1], ARGV[1])
redis.call('DEL', KEYS[2])
if redis.call('GET', KEYS[3]) == ARGV[1] then redis.call('DEL', KEYS[3]) end
`;

export interface RenderJobsOptions {
  endpoint: Endpoint;
  events: RenderEvents;
  /** Jobs and the limits, shared by every replica. */
  valkey: Valkey;
  /** Where finished renders are kept for good; without it they are held a while in Valkey. */
  store?: RenderStore;
  /** The record of kept renders, told of each one stored; without it storage alone is asked. */
  record?: RenderRecord;
  /**
   * What renders: the worker image, by digest. Inference code can change without a new model, so
   * it is part of a render's name too.
   */
  renderer?: string;
  now?: () => number;
  /** Before every key, so tests can share one Valkey. */
  prefix?: string;
  /** A poll lock's lease; tests shorten it. */
  leaseMs?: number;
}

/**
 * Render jobs on the Runpod endpoint, shared by every API replica through Valkey. Each is followed
 * on the endpoint that took it, so a render outlives a deploy to another endpoint. A render kept
 * in storage is served without a job on the endpoint; otherwise one job per distinct render: a
 * repeat shares the job, running or finished, so it is never paid for twice.
 */
export class RenderJobs {
  private readonly endpoint: Endpoint;
  private readonly events: RenderEvents;
  private readonly valkey: Valkey;
  private readonly store: RenderStore | undefined;
  private readonly record: RenderRecord | undefined;
  private readonly renderer: string;
  private readonly now: () => number;
  private readonly prefix: string;
  /** Status requests waiting on Runpod from this replica, by job. */
  private readonly polling = new Map<string, Promise<void>>();
  private readonly leaseMs: number;
  /** Shutting down: starting to follow no render. */
  private closed = false;
  private readonly logger = new Logger('RenderJobs');

  constructor(options: RenderJobsOptions) {
    this.endpoint = options.endpoint;
    this.events = options.events;
    this.valkey = options.valkey;
    this.store = options.store;
    this.record = options.record;
    this.renderer = options.renderer ?? '';
    this.now = options.now ?? Date.now;
    this.leaseMs = options.leaseMs ?? LEASE_MS;
    this.prefix = options.prefix ?? '';
  }

  /**
   * Starts rendering `input` with model `version`, or serves or shares the same render. `client` is who the per-minute limit counts
   * against; null for the app's own renders, such as the listening test's clips, which have none.
   */
  async start(input: InferenceRequest, version: string, client: string | null): Promise<RenderJob> {
    const hash = this.hashOf(input);
    const job: Job = {
      id: randomUUID(),
      voice: input.voice,
      version,
      hash,
      createdAt: this.now(),
      status: 'queued',
      polledAt: 0,
    };

    if (await this.store?.has(version, hash)) return this.keptJob(job);

    const answer = await this.shared(
      () =>
        this.valkey.eval(
          START,
          3,
          this.key('render', `${version}:${hash}`),
          this.key('rate', client ?? ''),
          this.key('job', job.id),
          this.key('job', ''),
          job.id,
          job.createdAt,
          client === null ? 0 : LIMITS.perClientPerMinute,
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

    const undo = () =>
      this.shared(() =>
        this.valkey.eval(
          UNDO,
          3,
          this.key('rate', client ?? ''),
          this.key('job', job.id),
          this.key('render', `${version}:${hash}`),
          job.id,
        ),
      );
    try {
      job.endpointId = await this.endpoint.run(input);
      job.endpointUrl = this.endpoint.url;
    } catch (error) {
      await undo();
      throw error;
    }
    try {
      await this.save(job);
    } catch (error) {
      // Valkey may have filled since START: cancel the job, as no one could follow it.
      await this.endpoint.cancel(job.endpointId).catch((cancelling: unknown) => {
        this.logger.error(
          `Render ${job.id} (${job.endpointId ?? ''}) was not saved or cancelled: ${String(cancelling)}`,
        );
      });
      await undo().catch(() => undefined);
      throw error;
    }
    this.events.started(input.voice);
    return this.view(job);
  }

  /** The render's name in storage, under its release. */
  hashOf(input: InferenceRequest): string {
    return renderHash(this.renderer, input);
  }

  /**
   * The render of `input` with model `version` if storage keeps it, served as `start` serves it;
   * otherwise undefined. Never starts a job. The record is asked first and storage confirms what
   * it says is kept; without an answer from the record, storage alone is asked.
   */
  async kept(input: InferenceRequest, version: string): Promise<RenderJob | undefined> {
    const hash = this.hashOf(input);
    const recorded = await this.record?.kept(version, [hash]).then(
      (kept) => kept.has(hash),
      (error: unknown) => {
        this.logger.warn(`The record of kept renders could not be asked: ${String(error)}`);
        return undefined;
      },
    );
    if (recorded === false || !(await this.store?.has(version, hash))) return undefined;
    return this.keptJob({
      id: '',
      voice: input.voice,
      version,
      hash,
      createdAt: this.now(),
      status: 'completed',
      polledAt: 0,
    });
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

  /**
   * For a replica shutting down: starts following no more renders, and gives those it is following
   * up to `ms` to answer and be saved. One still waiting after that is not lost: its lease lapses
   * once Valkey closes, and another replica takes it over.
   */
  async close(ms: number): Promise<void> {
    this.closed = true;
    let timer: NodeJS.Timeout | undefined;
    const enough = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, ms);
    });
    await Promise.race([Promise.all(this.polling.values()), enough]);
    clearTimeout(timer);
  }

  /** The FLAC of a completed job; undefined if there is none. */
  async audio(id: string): Promise<Buffer | undefined> {
    const job = await this.load(id);
    if (job?.status !== 'completed') return undefined;
    if (job.audio === 'stored') return this.store?.get(job.version, job.hash);
    return (await this.shared(() => this.valkey.getBuffer(this.key('audio', id)))) ?? undefined;
  }

  /**
   * One record per kept render, however often it is asked for: these requests take nothing from
   * the limits, so they must not be able to fill Valkey either.
   */
  private async keptJob(job: Job): Promise<RenderJob> {
    const { version, hash } = job;
    const id = `kept-${createHash('sha256').update(`${version}/${hash}`).digest('hex').slice(0, 32)}`;
    const kept: Job = { ...job, id, status: 'completed', audio: 'stored' };
    await this.shared(() =>
      this.valkey.set(this.key('job', id), JSON.stringify(kept), 'PX', LIMITS.doneMs, 'NX'),
    );
    this.events.cached(job.voice);
    return this.view(kept);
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
    await this.shared(() =>
      this.valkey.set(this.key('job', job.id), JSON.stringify(job), 'PX', kept(job)),
    );
  }

  /**
   * Saves the job unless another poll has had it since it was read, with `polledAt` then; drops
   * the answer if so. Whether it saved.
   */
  private async saveHeld(job: Job, token: string, polledAt: number): Promise<boolean> {
    const save = () =>
      this.valkey.eval(
        SAVE_HELD,
        2,
        this.key('poll', job.id),
        this.key('job', job.id),
        token,
        JSON.stringify(job),
        kept(job),
        polledAt,
        job.status === 'completed' ? '1' : '0',
      );
    if (this.closed) {
      // Valkey closing under a replica that stops is no outage: another replica takes the job over.
      return save().then(
        (saved) => saved === 1,
        (error: unknown) => {
          this.logger.warn(
            `Render ${job.id} was not saved as this replica stopped: ${String(error)}`,
          );
          return false;
        },
      );
    }
    if ((await this.shared(save)) === 1) return true;
    this.logger.warn(`Render ${job.id} was overtaken while followed: answer dropped`);
    return false;
  }

  /** Asks Runpod about the job, unless another request is, or did within the last second. */
  private async poll(id: string): Promise<void> {
    if (this.closed) return;
    const lock = this.key('poll', id);
    const token = randomUUID();
    if ((await this.valkey.set(lock, token, 'PX', this.leaseMs, 'NX')) !== 'OK') return;
    // Held for as long as Runpod takes to answer, and no longer once this replica is gone.
    const renewal = setInterval(() => {
      this.valkey.eval(RENEW, 1, lock, token, this.leaseMs).catch(() => undefined);
    }, this.leaseMs / 3);
    renewal.unref();
    try {
      // Read again under the lock: another replica may have just asked.
      const job = await this.load(id);
      const now = this.now();
      if (!job || finished(job) || now - job.polledAt < LIMITS.pollMs || !job.endpointId) return;
      const read = job.polledAt;
      job.polledAt = now;
      const finish = await this.follow(job, job.endpointId, now);
      if ((await this.saveHeld(job, token, read)) && finish) {
        this.events.finished(job.voice, finish.outcome, finish.answer);
      }
    } finally {
      clearInterval(renewal);
      await this.release(id, token);
    }
  }

  /** Deletes the job's poll lock if it is still the one taken with `token`. */
  private async release(id: string, token: string): Promise<void> {
    await this.valkey.eval(RELEASE, 1, this.key('poll', id), token);
  }

  /** Asks Runpod about the job and updates it: how it ended, if it did. */
  private async follow(job: Job, endpointId: string, now: number): Promise<Finish | undefined> {
    let answer: EndpointJob | undefined;
    try {
      answer = await this.endpointOf(job).status(endpointId);
    } catch (error) {
      // A passing failure is asked again; one that outlasts any render ends the job.
      if (now - job.createdAt > LIMITS.lostMs) {
        return this.fail(job, 'The render could not be followed.', undefined, String(error));
      }
      return undefined;
    }
    if (!answer) return this.fail(job, 'The render was lost.', undefined);
    switch (answer.status) {
      case 'COMPLETED':
        return this.complete(job, answer);
      case 'IN_PROGRESS':
        job.status = 'running';
        return undefined;
      case 'IN_QUEUE':
        return this.queued(job, endpointId);
      default:
        return this.fail(job, 'The render failed.', answer, answer.error);
    }
  }

  private async queued(job: Job, endpointId: string): Promise<Finish | undefined> {
    if (this.now() - job.createdAt > LIMITS.queuedMs) {
      await this.endpointOf(job)
        .cancel(endpointId)
        .catch(() => undefined);
      return this.fail(job, 'No worker became available in time.', undefined);
    }
    // Queued with no worker ready means one is starting cold, which the page explains.
    const cold = await this.noWorkerReady(job);
    job.status = cold ? 'starting' : 'queued';
    if (cold && !job.cold) {
      job.cold = true;
      this.events.coldStart(job.voice);
    }
    return undefined;
  }

  /** The endpoint that took the job, which may not be the one new jobs go to. */
  private endpointOf(job: Job): Endpoint {
    return job.endpointUrl ? this.endpoint.at(job.endpointUrl) : this.endpoint;
  }

  private async noWorkerReady(job: Job): Promise<boolean> {
    const health = await this.endpointOf(job)
      .health()
      .catch(() => undefined);
    if (!health) return false;
    const { idle = 0, ready = 0, running = 0 } = health.workers;
    return idle + ready + running === 0;
  }

  private async complete(job: Job, answer: EndpointJob): Promise<Finish> {
    const encoded = answer.output?.audioFlacBase64;
    if (!encoded) {
      // The handler's own errors explain a request it refused; anything else is the SDK's.
      return this.fail(job, shown(answer.output?.error), answer, answer.output?.error);
    }
    const audio = Buffer.from(encoded, 'base64');
    if (answer.output?.modelVersion) job.version = answer.output.modelVersion;
    // Storage being down costs the render's keeping, never the render.
    if (await this.store?.put(job.version, job.hash, audio)) {
      job.audio = 'stored';
      // The record missing a render costs only its offer as kept, never the render.
      await this.record?.record(job.version, job.hash).catch((error: unknown) => {
        this.logger.warn(`Render ${job.id} was kept but not recorded: ${String(error)}`);
        this.events.unrecorded?.();
      });
    } else {
      job.audio = 'held';
      await this.valkey.set(this.key('audio', job.id), audio, 'PX', LIMITS.keepMs);
    }
    job.status = 'completed';
    return { outcome: 'completed', answer };
  }

  private fail(job: Job, error: string, answer: EndpointJob | undefined, detail?: string): Finish {
    job.status = 'failed';
    job.error = error;
    if (detail) this.logger.warn(`Render ${job.id} failed: ${detail}`);
    return { outcome: 'failed', answer };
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
