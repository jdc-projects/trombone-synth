import { Logger } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { nameRequest } from '@trombone-synth/observability';

import { MetricsService } from '../metrics/metrics.service.ts';

// Probes and scrapes would drown real traffic in the logs and dilute the error rate.
const ignored = new Set(['/api/v1/health', '/metrics']);

/** Count, time and log every request. */
export function observeRequests(app: NestFastifyApplication): void {
  const metrics = app.get(MetricsService);
  const logger = new Logger('Http');

  const server = app.getHttpAdapter().getInstance();
  server.addHook('onRequest', (request, _reply, done) => {
    nameRequest(request.method, request.routeOptions.url);
    done();
  });
  server.addHook('onResponse', (request, reply, done) => {
    // The route pattern, not the URL, keeps the number of label values bounded.
    const route = request.routeOptions.url ?? 'unmatched';
    if (!ignored.has(route)) {
      const durationMs = Math.round(reply.elapsedTime);
      const { method } = request;
      const status = reply.statusCode;
      metrics.observeRequest({ method, route, status }, durationMs / 1000);
      logger.log({ method, route, status, durationMs });
    }
    done();
  });
}
