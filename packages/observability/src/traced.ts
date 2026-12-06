import { SpanStatusCode, trace } from '@opentelemetry/api';

/**
 * Runs `work` as one span, so what it calls is one trace rather than a trace each: for work no
 * request starts, such as the listening pool's build. A failure marks the span and is rethrown.
 */
export function traced<T>(name: string, work: () => Promise<T>): Promise<T> {
  return trace.getTracer('trombone-synth').startActiveSpan(name, async (span) => {
    try {
      return await work();
    } catch (error) {
      span.setStatus({ code: SpanStatusCode.ERROR });
      if (error instanceof Error) span.recordException(error);
      throw error;
    } finally {
      span.end();
    }
  });
}
