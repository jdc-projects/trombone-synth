import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';

import { HealthController } from './health/health.controller.ts';
import { MelodiesController } from './melodies/melodies.controller.ts';
import { MelodiesService } from './melodies/melodies.service.ts';
import { MetricsController } from './metrics/metrics.controller.ts';
import { MetricsService } from './metrics/metrics.service.ts';
import { ErrorReportingFilter } from './observability/error-reporting.filter.ts';
import { RendersController } from './renders/renders.controller.ts';
import { RendersService } from './renders/renders.service.ts';
import { CLOCK, FETCH, RUNPOD_RUNTIME_KEY, SpendService } from './spend/spend.service.ts';
import { VoicesController } from './voices/voices.controller.ts';
import { VoicesService } from './voices/voices.service.ts';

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
    SpendService,
    VoicesService,
    { provide: RUNPOD_RUNTIME_KEY, useValue: process.env['RUNPOD_RUNTIME_API_KEY'] },
    { provide: FETCH, useValue: fetch },
    { provide: CLOCK, useValue: Date.now },
    { provide: APP_FILTER, useClass: ErrorReportingFilter },
  ],
})
export class AppModule {}
