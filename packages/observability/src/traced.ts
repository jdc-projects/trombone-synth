import { context, ROOT_CONTEXT, SpanStatusCode, trace } from '@opentelemetry/api';
import { captureException } from '@sentry/node';

/**
 * Runs `work` as one span, so what it calls is one trace rather than a trace each: for work no
 * request starts, such as the listening pool's build. A failure marks the span and is rethrown.
 *
 * - `own`: the span starts a trace of its own, linked to the one it was started in, so a long part
 *   (a render and its polls) neither swells nor outlives that trace.
 * - `report`: a failure also goes to Sentry, on this span's trace. Only the outermost span reports,
 *   so a failure is one event, and parts still running when the whole has failed raise none.
 */
export function traced<T>(
  name: string,
  work: () => Promise<T>,
  { own = false, report = false }: { own?: boolean; report?: boolean } = {},
): Promise<T> {
  const within = trace.getActiveSpan()?.spanContext();
  const options = own && within ? { links: [{ context: within }] } : {};
  return trace
    .getTracer('trombone-synth')
    .startActiveSpan(name, options, own ? ROOT_CONTEXT : context.active(), async (span) => {
      try {
        return await work();
      } catch (error) {
        span.setStatus({ code: SpanStatusCode.ERROR, message: String(error) });
        span.recordException(error instanceof Error ? error : String(error));
        if (report) captureException(error);
        throw error;
      } finally {
        span.end();
      }
    });
}
