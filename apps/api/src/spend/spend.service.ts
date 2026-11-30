import { Inject, Injectable } from '@nestjs/common';
import { Gauge } from 'prom-client';

import { MetricsService } from '../metrics/metrics.service.ts';

/** Project training pods are named with this (scripts/src/training/launch.ts). */
const POD_PREFIX = 'trombone-synth-train-';
// Runpod is asked at most this often, however often Prometheus scrapes.
const REFRESH_MS = 60_000;

interface Pod {
  name: string;
  status: string;
  createdAt: string;
  env?: Record<string, string>;
}

export interface Spend {
  balanceUsd?: number;
  trainingPods?: number;
  /** Project pods still present after the deadline they were launched with. */
  overduePods?: number;
}

export const RUNPOD_RUNTIME_KEY = Symbol('RUNPOD_RUNTIME_KEY');
export const FETCH = Symbol('FETCH');
export const CLOCK = Symbol('CLOCK');

/**
 * Runpod spend as metrics: the balance and the project's training pods. Read with the runtime
 * key; without one (locally), nothing is reported.
 */
@Injectable()
export class SpendService {
  private latest: Promise<Spend> | undefined;
  private takenAt = -Infinity;

  constructor(
    @Inject(MetricsService) metrics: MetricsService,
    @Inject(RUNPOD_RUNTIME_KEY) private readonly key: string | undefined,
    @Inject(FETCH) private readonly fetcher: typeof fetch,
    @Inject(CLOCK) private readonly now: () => number,
  ) {
    const registers = [metrics.registry];
    // Labelled, so a reading Runpod refused is absent rather than an unset gauge's 0, which
    // would look like an empty balance.
    const report = (name: string, help: string, pick: (spend: Spend) => number | undefined) =>
      new Gauge({
        name,
        help,
        registers,
        labelNames: ['provider'],
        collect: async function (this: Gauge<'provider'>) {
          this.reset();
          const value = pick(await read());
          if (value !== undefined) this.set({ provider: 'runpod' }, value);
        },
      });
    const read = () => this.spend();
    report('runpod_balance_usd', 'Runpod credit balance in USD.', (spend) => spend.balanceUsd);
    report(
      'runpod_training_pods',
      'Project training pods not yet terminated.',
      (spend) => spend.trainingPods,
    );
    report(
      'runpod_training_pods_overdue',
      'Project training pods still present after their deadline.',
      (spend) => spend.overduePods,
    );
  }

  /** The latest reading, refreshed when older than a minute; empty fields when Runpod failed. */
  spend(): Promise<Spend> {
    if (!this.key) return Promise.resolve({});
    if (!this.latest || this.now() - this.takenAt >= REFRESH_MS) {
      this.takenAt = this.now();
      this.latest = this.read(this.key);
    }
    return this.latest;
  }

  private async read(key: string): Promise<Spend> {
    const get = async (path: string): Promise<unknown> => {
      const response = await this.fetcher(`https://api.runpod.io${path}`, {
        headers: { Authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) throw new Error(`Runpod answered ${response.status.toString()}`);
      return response.json();
    };
    const [balance, pods] = await Promise.allSettled<
      [Promise<{ balanceAmount?: unknown }>, Promise<{ pods?: Pod[] }>]
    >([
      get('/v2/billing/balance') as Promise<{ balanceAmount?: unknown }>,
      get('/v2/pods') as Promise<{ pods?: Pod[] }>,
    ]);
    // Anything unexpected leaves its figure absent, never breaks the whole scrape.
    const spend: Spend = {};
    if (balance.status === 'fulfilled' && typeof balance.value.balanceAmount === 'number') {
      spend.balanceUsd = balance.value.balanceAmount;
    }
    if (pods.status === 'fulfilled' && Array.isArray(pods.value.pods)) {
      const ours = pods.value.pods.filter(
        (pod) => pod.name.startsWith(POD_PREFIX) && pod.status !== 'TERMINATED',
      );
      spend.trainingPods = ours.length;
      spend.overduePods = ours.filter((pod) => {
        const deadline = Number(pod.env?.TROMBONE_DEADLINE) * 1000;
        return Number.isFinite(deadline) && deadline > 0 && this.now() > deadline;
      }).length;
    }
    return spend;
  }
}
