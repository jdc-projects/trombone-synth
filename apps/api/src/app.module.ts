import path from 'node:path';

import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';

import { HealthController } from './health/health.controller.ts';
import { MelodiesController } from './melodies/melodies.controller.ts';
import { MelodiesService, RECORDINGS_DIR } from './melodies/melodies.service.ts';
import { MetricsController } from './metrics/metrics.controller.ts';
import { MetricsService } from './metrics/metrics.service.ts';
import { ErrorReportingFilter } from './observability/error-reporting.filter.ts';
import { RendersController } from './renders/renders.controller.ts';
import { endpoint } from './renders/endpoint.client.ts';
import { RenderJobs } from './renders/render-jobs.ts';
import { RENDER_JOBS, RendersService } from './renders/renders.service.ts';
import { VoicesController } from './voices/voices.controller.ts';
import { MODELS_DIR, VoicesService } from './voices/voices.service.ts';

@Module({
  controllers: [
    HealthController,
    MelodiesController,
    MetricsController,
    RendersController,
    VoicesController,
  ],
  providers: [
    MelodiesService,
    MetricsService,
    RendersService,
    VoicesService,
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
    {
      provide: RENDER_JOBS,
      inject: [MetricsService],
      // No endpoint configured, no model renders: the voices still convert. The SDK's local
      // server needs no key.
      useFactory: (metrics: MetricsService) => {
        const url = process.env['RUNPOD_ENDPOINT_URL'];
        if (!url) return null;
        const client = endpoint(url, process.env['RUNPOD_RUNTIME_API_KEY'], fetch);
        metrics.watchEndpoint(() => client.health());
        return new RenderJobs(client, metrics.renderEvents());
      },
    },
    { provide: APP_FILTER, useClass: ErrorReportingFilter },
  ],
})
export class AppModule {}
