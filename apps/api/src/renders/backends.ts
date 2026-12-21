import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { Valkey } from 'iovalkey';

import { KeptRenders } from '../database/kept-renders.ts';
import { VoicesService } from '../voices/voices.service.ts';
import { storageFrom } from '../storage/s3.ts';
import type { RenderJobs } from './render-jobs.ts';
import { renderStore, type RenderStore } from './render-store.ts';
import { RENDER_JOBS } from './renders.service.ts';

export const VALKEY = Symbol('VALKEY');
export const RENDER_STORE = Symbol('RENDER_STORE');

type Environment = Record<string, string | undefined>;

/**
 * Valkey at `VALKEY_URL`, which every replica shares; null without one. A command fails at once
 * while Valkey is unreachable, rather than waiting for it to return.
 */
export function valkeyFrom(env: Environment): Valkey | null {
  const url = env['VALKEY_URL'];
  if (!url) return null;
  const logger = new Logger('Valkey');
  const client = new Valkey(url, {
    password: env['VALKEY_PASSWORD'] || undefined,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
    connectTimeout: 2000,
    commandTimeout: 2000,
  });
  // It reconnects by itself; one line when it goes and one when it is back.
  let reachable = true;
  client.on('error', (error: unknown) => {
    if (reachable) logger.warn(`Valkey is unreachable: ${String(error)}`);
    reachable = false;
  });
  client.on('ready', () => {
    if (!reachable) logger.log('Valkey is reachable again');
    reachable = true;
  });
  return client;
}

/** RustFS at `STORAGE_URL`; null without one, when renders are not kept past a while. */
export function storeFrom(env: Environment): RenderStore | null {
  const config = storageFrom(env);
  return config ? renderStore(config) : null;
}

/**
 * Readies storage for the deployed models when the API starts, then makes the record of kept
 * renders match it; lets go of Valkey at the end.
 */
/**
 * How long a replica shutting down waits for the renders it is following: as long as keeping one
 * in storage, and with the requests drained first (as long again at most) and the traces sent
 * after, inside the pod's 30 s grace period. A render still being followed after that is not lost.
 */
const SETTLE_MS = 10_000;

@Injectable()
export class RenderBackends implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('RenderBackends');

  constructor(
    @Inject(VALKEY) private readonly valkey: Valkey | null,
    @Inject(RENDER_STORE) private readonly store: RenderStore | null,
    @Inject(VoicesService) private readonly voices: VoicesService,
    @Inject(KeptRenders) private readonly kept: KeptRenders,
    @Inject(RENDER_JOBS) private readonly jobs: RenderJobs | null,
  ) {}

  /** Not awaited: the API serves while storage is readied, or while it is down. */
  onApplicationBootstrap(): void {
    void this.ready();
  }

  /** Readies storage, then the record; the record is left as it was if either cannot be reached. */
  async ready(): Promise<void> {
    const store = this.store;
    if (!store) return;
    const deployed = this.voices.deployedVersions();
    try {
      await store.prepare(deployed);
    } catch (error) {
      this.logger.warn(`Render storage could not be readied: ${String(error)}`);
      return;
    }
    if (!this.kept.enabled) return;
    try {
      await this.kept.sync(deployed, (tag) => store.list(tag));
    } catch (error) {
      this.logger.warn(
        `The record of kept renders could not be brought up to date: ${String(error)}`,
      );
    }
  }

  /** Once the server has stopped taking requests, so no render starts being followed after. */
  async onApplicationShutdown(): Promise<void> {
    await this.jobs?.settle(SETTLE_MS);
    await this.valkey?.quit().catch(() => undefined);
  }
}
