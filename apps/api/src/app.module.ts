import path from 'node:path';

import { Logger, Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';

import { Database, PRISMA, prismaFrom } from './database/database.ts';
import { KeptRenders } from './database/kept-renders.ts';
import { VoteTotals } from './database/vote-totals.ts';
import { HealthController } from './health/health.controller.ts';
import { CurrentPool } from './listening/current-pool.ts';
import { ListeningController } from './listening/listening.controller.ts';
import { CURRENT_POOL, LISTENING_PAIRS, ListeningService } from './listening/listening.service.ts';
import { ListeningPairs } from './listening/pairs.ts';
import { poolInputs, poolKey } from './listening/pool.ts';
import { poolStore } from './listening/pool-store.ts';
import { MelodiesController } from './melodies/melodies.controller.ts';
import { MelodiesService, RECORDINGS_DIR } from './melodies/melodies.service.ts';
import { MetricsController } from './metrics/metrics.controller.ts';
import { MetricsService } from './metrics/metrics.service.ts';
import { ErrorReportingFilter } from './observability/error-reporting.filter.ts';
import { RENDER_STORE, RenderBackends, storeFrom, VALKEY, valkeyFrom } from './renders/backends.ts';
import { RendersController } from './renders/renders.controller.ts';
import { endpoint } from './renders/endpoint.client.ts';
import { RenderJobs } from './renders/render-jobs.ts';
import type { RenderStore } from './renders/render-store.ts';
import { RENDER_JOBS, RendersService } from './renders/renders.service.ts';
import { VoicesController } from './voices/voices.controller.ts';
import { storageFrom } from './storage/s3.ts';
import { MODELS_DIR, VoicesService } from './voices/voices.service.ts';
import type { Valkey } from 'iovalkey';

import { TraceFlush } from './observability/trace-flush.ts';
import type { PrismaClient } from './.generated/prisma/client.ts';

@Module({
  controllers: [
    HealthController,
    ListeningController,
    MelodiesController,
    MetricsController,
    RendersController,
    VoicesController,
  ],
  providers: [
    ListeningService,
    MelodiesService,
    MetricsService,
    RenderBackends,
    RendersService,
    TraceFlush,
    VoicesService,
    VoteTotals,
    // The deployed models, which `npm run models` fetches; the API reads their manifests.
    {
      provide: MODELS_DIR,
      useValue: process.env['MODELS_DIR'] ?? path.resolve('../model/models'),
    },
    // The test tunes' real recordings: the repository's in development, copied into the image.
    {
      provide: RECORDINGS_DIR,
      useValue: process.env['RECORDINGS_DIR'] ?? path.resolve('../../recordings/test'),
    },
    // The listening test's vote totals and the record of kept renders; without a database
    // everything but voting and the record still works.
    { provide: PRISMA, useFactory: () => prismaFrom(process.env) },
    {
      provide: KeptRenders,
      inject: [PRISMA],
      useFactory: (prisma: PrismaClient | null) => new KeptRenders(prisma),
    },
    {
      provide: Database,
      inject: [PRISMA, MetricsService],
      useFactory: (prisma: PrismaClient | null, metrics: MetricsService) => {
        const database = new Database(prisma);
        if (prisma) metrics.watchDatabase(() => database.state() === 'up');
        return database;
      },
    },
    { provide: VALKEY, useFactory: () => valkeyFrom(process.env) },
    { provide: RENDER_STORE, useFactory: () => storeFrom(process.env) },
    // The listening test's pool for the deployed models, which the deploy's job builds in RustFS
    // under the key both work out from the same inputs. Without it the test is off, not the API.
    {
      provide: CURRENT_POOL,
      inject: [VoicesService],
      useFactory: async (voices: VoicesService) => {
        const storage = storageFrom(process.env);
        if (!storage) return null;
        try {
          const inputs = await poolInputs(process.env, voices);
          return new CurrentPool({
            store: poolStore(storage),
            key: poolKey(inputs),
            sources: inputs.sources,
          });
        } catch (error) {
          new Logger('ListeningTest').error(`The listening test is off: ${String(error)}`);
          return null;
        }
      },
    },
    {
      provide: LISTENING_PAIRS,
      inject: [VALKEY],
      useFactory: (valkey: Valkey | null) => (valkey ? new ListeningPairs({ valkey }) : null),
    },
    {
      provide: RENDER_JOBS,
      inject: [MetricsService, VALKEY, RENDER_STORE, KeptRenders],
      // No endpoint configured, no model renders: the voices still convert. The SDK's local
      // server needs no key. Renders need Valkey, which holds the limits on what they cost.
      useFactory: (
        metrics: MetricsService,
        valkey: Valkey | null,
        store: RenderStore | null,
        kept: KeptRenders,
      ) => {
        const url = process.env['RUNPOD_ENDPOINT_URL'];
        if (!url) return null;
        if (!valkey) throw new Error('RUNPOD_ENDPOINT_URL is set, so VALKEY_URL must be too.');
        const client = endpoint(url, process.env['RUNPOD_RUNTIME_API_KEY'], fetch);
        metrics.watchEndpoint(() => client.health());
        return new RenderJobs({
          endpoint: client,
          events: metrics.renderEvents(),
          valkey,
          ...(store ? { store } : {}),
          ...(kept.enabled ? { record: kept } : {}),
          renderer: process.env['WORKER_IMAGE'] ?? '',
        });
      },
    },
    { provide: APP_FILTER, useClass: ErrorReportingFilter },
  ],
})
export class AppModule {}
