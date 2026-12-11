import { Injectable } from '@nestjs/common';
import type { VoiceId } from '@trombone-synth/contracts';
import { collectDefaultMetrics, Counter, Gauge, Histogram, Registry } from 'prom-client';

import type { EndpointHealth, EndpointJob } from '../renders/endpoint.client.ts';
import type { Refusal, RenderEvents } from '../renders/render-jobs.ts';

export interface RequestLabels {
  method: string;
  route: string;
  status: number;
}

// Seconds: a warm render takes a few, a cold start up to a few minutes.
const RENDER_BUCKETS = [0.5, 1, 2, 5, 10, 20, 30, 60, 120, 300, 600];

@Injectable()
export class MetricsService {
  readonly registry = new Registry();
  private readonly requests: Histogram<keyof RequestLabels>;
  private readonly renders: Counter<'voice' | 'outcome'>;
  private readonly refusals: Counter<'reason'>;
  private readonly coldStarts: Counter<'voice'>;
  private readonly notesMoved: Counter<'voice'>;
  private readonly unrecorded: Counter;
  private readonly queued: Histogram<'voice'>;
  private readonly inference: Histogram<'voice'>;

  constructor() {
    collectDefaultMetrics({ register: this.registry });
    const registers = [this.registry];
    this.requests = new Histogram({
      name: 'http_request_duration_seconds',
      help: 'HTTP request duration; its count is the request rate.',
      labelNames: ['method', 'route', 'status'],
      registers,
    });
    this.renders = new Counter({
      name: 'renders_total',
      help: 'Model renders by voice and outcome: started, cached (served without the endpoint), completed, failed.',
      labelNames: ['voice', 'outcome'],
      registers,
    });
    this.refusals = new Counter({
      name: 'renders_refused_total',
      help: 'Renders refused: by the rate limit, or as Valkey is unavailable.',
      labelNames: ['reason'],
      registers,
    });
    this.coldStarts = new Counter({
      name: 'render_cold_starts_total',
      help: 'Renders that had to wait for a worker to start.',
      labelNames: ['voice'],
      registers,
    });
    this.notesMoved = new Counter({
      name: 'notes_moved_total',
      help: 'Notes moved by octaves into a voice’s range.',
      labelNames: ['voice'],
      registers,
    });
    this.unrecorded = new Counter({
      name: 'render_index_failures_total',
      help: 'Renders kept in storage that the record of kept renders in Postgres could not be told of.',
      registers,
    });
    this.queued = new Histogram({
      name: 'render_queue_seconds',
      help: 'Time a render waited for a worker, cold starts included.',
      labelNames: ['voice'],
      buckets: RENDER_BUCKETS,
      registers,
    });
    this.inference = new Histogram({
      name: 'render_inference_seconds',
      help: 'Time a worker took to render.',
      labelNames: ['voice'],
      buckets: RENDER_BUCKETS,
      registers,
    });
  }

  observeRequest(labels: RequestLabels, seconds: number): void {
    this.requests.observe({ ...labels }, seconds);
  }

  observeNotesMoved(voice: VoiceId, count: number): void {
    this.notesMoved.inc({ voice }, count);
  }

  /**
   * The endpoint's workers by state, read from its health at most once a minute, so an endpoint
   * that does not scale down can raise an alert.
   */
  watchEndpoint(health: () => Promise<EndpointHealth>, now: () => number = Date.now): void {
    let latest: Promise<EndpointHealth | undefined> | undefined;
    let takenAt = -Infinity;
    new Gauge({
      name: 'runpod_endpoint_workers',
      help: 'Workers on the inference endpoint, by state.',
      labelNames: ['state'],
      registers: [this.registry],
      collect: async function (this: Gauge<'state'>) {
        if (!latest || now() - takenAt >= 60_000) {
          takenAt = now();
          latest = health().catch(() => undefined);
        }
        const workers = (await latest)?.workers ?? {};
        this.reset();
        for (const [state, count] of Object.entries(workers)) this.set({ state }, count);
      },
    });
    new Gauge({
      name: 'runpod_endpoint_jobs',
      help: 'Jobs on the inference endpoint, by state, as its health reports them.',
      labelNames: ['state'],
      registers: [this.registry],
      collect: async function (this: Gauge<'state'>) {
        const jobs = (await latest)?.jobs ?? {};
        this.reset();
        for (const [state, count] of Object.entries(jobs)) this.set({ state }, count);
      },
    });
  }

  /** Whether the API can reach the listening test's database, from the latest reading. */
  watchDatabase(up: () => boolean): void {
    new Gauge({
      name: 'database_up',
      help: 'Whether the API can reach its database: 1 if it answers, 0 if not.',
      registers: [this.registry],
      collect: function (this: Gauge) {
        this.set(up() ? 1 : 0);
      },
    });
  }

  /** What the render jobs report, as metrics. */
  renderEvents(): RenderEvents {
    return {
      started: (voice) => {
        this.renders.inc({ voice, outcome: 'started' });
      },
      cached: (voice) => {
        this.renders.inc({ voice, outcome: 'cached' });
      },
      coldStart: (voice) => {
        this.coldStarts.inc({ voice });
      },
      refused: (reason: Refusal) => {
        this.refusals.inc({ reason });
      },
      unrecorded: () => {
        this.unrecorded.inc();
      },
      finished: (voice, outcome, job: EndpointJob | undefined) => {
        this.renders.inc({ voice, outcome });
        if (job?.delayTime !== undefined) this.queued.observe({ voice }, job.delayTime / 1000);
        if (job?.executionTime !== undefined) {
          this.inference.observe({ voice }, job.executionTime / 1000);
        }
      },
    };
  }
}
