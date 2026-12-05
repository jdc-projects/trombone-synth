import { isSpanContextValid, trace, TraceFlags } from '@opentelemetry/api';

/**
 * The active span as Sentry's `sentry-trace` value, to hand to work done elsewhere (a Runpod job),
 * so its spans join this trace; undefined outside a span.
 */
export function traceContext(): { sentryTrace: string } | undefined {
  const context = trace.getActiveSpan()?.spanContext();
  if (!context || !isSpanContextValid(context)) return undefined;
  // The sampled flag is one bit of the trace flags.
  const sampled = (context.traceFlags & TraceFlags.SAMPLED) === 0 ? '0' : '1';
  return { sentryTrace: `${context.traceId}-${context.spanId}-${sampled}` };
}
