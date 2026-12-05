import { W3CTraceContextPropagator } from '@opentelemetry/core';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-proto';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { BatchSpanProcessor } from '@opentelemetry/sdk-trace';
import * as Sentry from '@sentry/node';

import { type Component, sentryOptions } from './sentry-options.ts';
import { routine, spanTargets } from './tracing.ts';

/**
 * Traces this process with OpenTelemetry, to Tempo and to Sentry, and reports its errors to Sentry
 * on the same traces. Called before anything it traces is loaded.
 */
let sdk: NodeSDK | undefined;

export function startObservability(component: Component, env = process.env): void {
  const targets = spanTargets(env);
  if (targets.length > 0) {
    sdk = new NodeSDK({
      serviceName: `trombone-synth-${component}`,
      // Traces only: Prometheus scrapes the metrics and Loki collects the logs from stdout.
      metricReaders: [],
      logRecordProcessors: [],
      // Only the trace goes on with outgoing calls: not the browser's baggage, which would reach
      // third parties such as Runpod.
      textMapPropagator: new W3CTraceContextPropagator(),
      spanProcessors: targets.map(
        (target) => new BatchSpanProcessor({ exporter: new OTLPTraceExporter(target) }),
      ),
      instrumentations: [
        getNodeAutoInstrumentations({
          // Every file read, lookup and socket: noise, not requests.
          '@opentelemetry/instrumentation-fs': { enabled: false },
          '@opentelemetry/instrumentation-dns': { enabled: false },
          '@opentelemetry/instrumentation-net': { enabled: false },
          '@opentelemetry/instrumentation-http': {
            ignoreIncomingRequestHook: (request) => routine(request.headers['user-agent']),
          },
        }),
      ],
    });
    sdk.start();
  }
  const options = sentryOptions(env, component);
  if (options) {
    Sentry.init({
      ...options,
      integrations: (defaults) => [...defaults, Sentry.openTelemetryIntegration()],
    });
  }
}

/**
 * Sends the spans still batched, then stops tracing: called as the process ends, from its own
 * shutdown, so the signal that ends it keeps its usual effect.
 */
export async function flushObservability(): Promise<void> {
  await sdk?.shutdown();
  sdk = undefined;
}
