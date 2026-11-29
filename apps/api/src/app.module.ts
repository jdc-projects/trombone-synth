import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';

import { HealthController } from './health/health.controller.ts';
import { MetricsController } from './metrics/metrics.controller.ts';
import { MetricsService } from './metrics/metrics.service.ts';
import { ErrorReportingFilter } from './observability/error-reporting.filter.ts';
import { VoicesController } from './voices/voices.controller.ts';
import { VoicesService } from './voices/voices.service.ts';

@Module({
  controllers: [HealthController, MetricsController, VoicesController],
  providers: [
    MetricsService,
    VoicesService,
    { provide: APP_FILTER, useClass: ErrorReportingFilter },
  ],
})
export class AppModule {}
