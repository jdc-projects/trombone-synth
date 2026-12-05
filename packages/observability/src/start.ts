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
export function startObservability(component: Component, env = process.env): void {
  const targets = spanTargets(env);
  if (targets.length > 0) {
    const sdk = new NodeSDK({
      serviceName: `trombone-synth-${component}`,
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
    // Spans still batched are sent before the process ends.
    process.once('SIGTERM', () => void sdk.shutdown());
    process.once('beforeExit', () => void sdk.shutdown());
  }
  const options = sentryOptions(env, component);
  if (options) {
    Sentry.init({
      ...options,
      integrations: (defaults) => [...defaults, Sentry.openTelemetryIntegration()],
    });
  }
}
