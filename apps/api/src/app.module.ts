import { Module } from '@nestjs/common';

import { HealthController } from './health/health.controller.ts';
import { MetricsController } from './metrics/metrics.controller.ts';
import { MetricsService } from './metrics/metrics.service.ts';
import { VoicesController } from './voices/voices.controller.ts';
import { VoicesService } from './voices/voices.service.ts';

@Module({
  controllers: [HealthController, MetricsController, VoicesController],
  providers: [MetricsService, VoicesService],
})
export class AppModule {}
