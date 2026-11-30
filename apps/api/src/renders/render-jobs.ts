import { createHash, randomUUID } from 'node:crypto';

import { Logger } from '@nestjs/common';
import type { InferenceRequest, RenderJob, RenderStatus, VoiceId } from '@trombone-synth/contracts';

import type { Endpoint, EndpointJob } from './endpoint.client.ts';

/** Limits on what renders may cost: docs/specs/architecture/api.md#limits-and-protection. */
export const LIMITS = {
  /** Endpoint jobs one client may start a minute; shared and cached renders are free. */
  perClientPerMinute: 6,
  /** Endpoint jobs a UTC day, whoever asks, which bounds serving spend. */
  perDay: 100,
  /** A job still queued after this long has no worker coming, and is cancelled. */
  queuedMs: 10 * 60_000,
  /** Past its queue limit and the endpoint's own execution limit, a job cannot still be running. */
  lostMs: 13 * 60_000,
  /** How long an unfinished or failed job can be asked about. */
  keepMs: 30 * 60_000,
  /** Audio of finished jobs, kept for repeats, by total size. */
  cacheBytes: 64 * 1024 * 1024,
  /** Runpod is asked about one job at most this often. */
  pollMs: 1000,
  /** The longest a status request waits on Runpod before answering with what is known. */
  answerMs: 2000,
};

export type Refusal = 'rate' | 'daily';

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
  version: string;
  key: string;
  createdAt: number;
  status: RenderStatus;
  endpointId?: string;
  error?: string;
  audio?: Buffer;
  polledAt: number;
  cold?: boolean;
  /** One status request at a time: the local server renders while it answers. */
  polling?: Promise<void>;
}

const finished = (job: Job) => job.status === 'completed' || job.status === 'failed';

// The SDK reports an exception as JSON with a traceback, which is for the logs, not the page.
function shown(error: string | undefined): string {
  return error && !error.trimStart().startsWith('{') ? error : 'The render failed.';
}

/**
 * Render jobs on the Runpod endpoint, in memory: the API runs as one replica. One job per
 * distinct render: a repeat shares the job, running or finished, so it is never paid for twice.
 */
export class RenderJobs {
  private readonly jobs = new Map<string, Job>();
  private readonly byKey = new Map<string, Job>();
  private cachedBytes = 0;
  private readonly starts = new Map<string, number[]>();
  private day = '';
  private today = 0;
  private readonly logger = new Logger('RenderJobs');

  constructor(
    private readonly endpoint: Endpoint,
    private readonly events: RenderEvents,
    private readonly now: () => number = Date.now,
  ) {}

  /** Starts rendering `input` with model `version`, or shares the same render already asked for. */
  async start(input: InferenceRequest, version: string, client: string): Promise<RenderJob> {
    this.forget();
    const key = createHash('sha256')
      .update(JSON.stringify([version, input.voice, input.f0Hz, input.loudnessDb]))
      .digest('hex');
    const existing = this.byKey.get(key);
    if (existing && existing.status !== 'failed') {
      if (existing.status === 'completed') this.events.cached(input.voice);
      return this.view(existing);
    }
    // Everything up to the first await happens at once, so concurrent requests cannot all pass
    // the limits or all start the same render.
    const undo = this.reserve(client);
    const job: Job = {
      id: randomUUID(),
      voice: input.voice,
      version,
      key,
      createdAt: this.now(),
      status: 'queued',
      polledAt: 0,
    };
    this.jobs.set(job.id, job);
    this.byKey.set(key, job);
    try {
      job.endpointId = await this.endpoint.run(input);
    } catch (error) {
      this.jobs.delete(job.id);
      this.byKey.delete(key);
      undo();
      throw error;
    }
    this.events.started(input.voice);
    return this.view(job);
  }

  /**
   * The job's progress, asking Runpod when it is still under way; undefined if unknown. Only the
   * request that asks waits for the answer, and not for long: others answer at once with what is
   * known, and a slow answer (the SDK's local server renders inside it) lands on a later request.
   */
  async status(id: string): Promise<RenderJob | undefined> {
    const job = this.jobs.get(id);
    if (!job) return undefined;
    if (!finished(job) && !job.polling) {
      const polling = this.poll(job).finally(() => {
        job.polling = undefined;
      });
      job.polling = polling;
      let timer: NodeJS.Timeout | undefined;
      const enough = new Promise<void>((resolve) => {
        timer = setTimeout(resolve, LIMITS.answerMs);
      });
      await Promise.race([polling, enough]).finally(() => {
        clearTimeout(timer);
      });
    }
    return this.view(job);
  }

  /** The FLAC of a completed job. */
  audio(id: string): Buffer | undefined {
    return this.jobs.get(id)?.audio;
  }

  /** Counts a start against the limits, returning how to give it back if it does not happen. */
  private reserve(client: string): () => void {
    const now = this.now();
    const recent = (this.starts.get(client) ?? []).filter((at) => now - at < 60_000);
    if (recent.length >= LIMITS.perClientPerMinute) {
      this.events.refused('rate');
      throw new RenderRefusal('rate', 'Too many renders: wait a minute and try again.');
    }
    const day = new Date(now).toISOString().slice(0, 10);
    if (day !== this.day) [this.day, this.today] = [day, 0];
    if (this.today >= LIMITS.perDay) {
      this.events.refused('daily');
      throw new RenderRefusal('daily', 'Today’s render allowance is used up: try again tomorrow.');
    }
    this.starts.set(client, [...recent, now]);
    this.today += 1;
    return () => {
      this.starts.set(client, recent);
      this.today -= 1;
    };
  }

  private async poll(job: Job): Promise<void> {
    const now = this.now();
    if (now - job.polledAt < LIMITS.pollMs || !job.endpointId) return;
    job.polledAt = now;
    let answer: EndpointJob | undefined;
    try {
      answer = await this.endpoint.status(job.endpointId);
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
        this.complete(job, answer);
        return;
      case 'IN_PROGRESS':
        job.status = 'running';
        return;
      case 'IN_QUEUE':
        await this.queued(job);
        return;
      default:
        this.fail(job, 'The render failed.', answer, answer.error);
    }
  }

  private async queued(job: Job): Promise<void> {
    if (this.now() - job.createdAt > LIMITS.queuedMs && job.endpointId) {
      await this.endpoint.cancel(job.endpointId).catch(() => undefined);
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

  private complete(job: Job, answer: EndpointJob): void {
    const encoded = answer.output?.audioFlacBase64;
    if (!encoded) {
      // The handler's own errors explain a request it refused; anything else is the SDK's.
      this.fail(job, shown(answer.output?.error), answer, answer.output?.error);
      return;
    }
    job.audio = Buffer.from(encoded, 'base64');
    job.status = 'completed';
    if (answer.output?.modelVersion) job.version = answer.output.modelVersion;
    this.cachedBytes += job.audio.length;
    this.events.finished(job.voice, 'completed', answer);
    this.evict();
  }

  private fail(job: Job, error: string, answer: EndpointJob | undefined, detail?: string): void {
    job.status = 'failed';
    job.error = error;
    if (detail) this.logger.warn(`Render ${job.id} failed: ${detail}`);
    this.events.finished(job.voice, 'failed', answer);
  }

  /** Drops the oldest finished renders, and their jobs, once their audio passes the limit. */
  private evict(): void {
    // Maps keep insertion order, so the oldest go first.
    for (const job of this.jobs.values()) {
      if (this.cachedBytes <= LIMITS.cacheBytes) break;
      if (!job.audio) continue;
      this.cachedBytes -= job.audio.length;
      this.drop(job);
    }
  }

  /** Unfinished and failed jobs are forgotten after a while; finished ones when evicted. */
  private forget(): void {
    const now = this.now();
    for (const job of this.jobs.values()) {
      if (job.status !== 'completed' && now - job.createdAt > LIMITS.keepMs) this.drop(job);
    }
  }

  private drop(job: Job): void {
    this.jobs.delete(job.id);
    if (this.byKey.get(job.key) === job) this.byKey.delete(job.key);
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
