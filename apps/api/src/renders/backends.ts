import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { Valkey } from 'iovalkey';

import { VoicesService } from '../voices/voices.service.ts';
import { renderStore, type RenderStore } from './render-store.ts';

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
  const url = env['STORAGE_URL'];
  if (!url) return null;
  return renderStore({
    url,
    bucket: env['STORAGE_BUCKET'] ?? 'trombone-synth',
    accessKey: env['STORAGE_ACCESS_KEY'] ?? '',
    secretKey: env['STORAGE_SECRET_KEY'] ?? '',
  });
}

/** Readies storage for the deployed models when the API starts, and lets go of Valkey at the end. */
@Injectable()
export class RenderBackends implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('RenderBackends');

  constructor(
    @Inject(VALKEY) private readonly valkey: Valkey | null,
    @Inject(RENDER_STORE) private readonly store: RenderStore | null,
    @Inject(VoicesService) private readonly voices: VoicesService,
  ) {}

  /** Not awaited: the API serves while storage is readied, or while it is down. */
  onApplicationBootstrap(): void {
    this.store?.prepare(this.voices.deployedVersions()).catch((error: unknown) => {
      this.logger.warn(`Render storage could not be readied: ${String(error)}`);
    });
  }

  async onApplicationShutdown(): Promise<void> {
    await this.valkey?.quit().catch(() => undefined);
  }
}
