import { Injectable } from '@nestjs/common';
import { collectDefaultMetrics, Histogram, Registry } from 'prom-client';

export interface RequestLabels {
  method: string;
  route: string;
  status: number;
}

@Injectable()
export class MetricsService {
  readonly registry = new Registry();
  private readonly requests: Histogram<keyof RequestLabels>;

  constructor() {
    collectDefaultMetrics({ register: this.registry });
    this.requests = new Histogram({
      name: 'http_request_duration_seconds',
      help: 'HTTP request duration; its count is the request rate.',
      labelNames: ['method', 'route', 'status'],
      registers: [this.registry],
    });
  }

  observeRequest(labels: RequestLabels, seconds: number): void {
    this.requests.observe({ ...labels }, seconds);
  }
}
