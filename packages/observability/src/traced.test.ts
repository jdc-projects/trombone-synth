import { context, SpanStatusCode, trace } from '@opentelemetry/api';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import {
  InMemorySpanExporter,
  SimpleSpanProcessor,
  TracerProvider,
} from '@opentelemetry/sdk-trace';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { traced } from './traced.ts';

const exporter = new InMemorySpanExporter();

beforeAll(() => {
  context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
  trace.setGlobalTracerProvider(
    new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter })] }),
  );
});

afterAll(() => {
  trace.disable();
  context.disable();
});

beforeEach(() => {
  exporter.reset();
});

/** A call made within the work, as a client library's would be. */
async function call(): Promise<void> {
  await Promise.resolve();
  trace.getTracer('client').startSpan('GET').end();
}

describe('traced', () => {
  it('puts what the work calls in one trace, under its span', async () => {
    expect(
      await traced('build', async () => {
        await call();
        await call();
        return 'built';
      }),
    ).toBe('built');

    const spans = exporter.getFinishedSpans();
    const build = spans.find((span) => span.name === 'build');
    expect(spans.map((span) => span.name)).toEqual(['GET', 'GET', 'build']);
    for (const span of spans) expect(span.spanContext().traceId).toBe(build?.spanContext().traceId);
    expect(
      spans.filter((span) => span.parentSpanContext?.spanId === build?.spanContext().spanId),
    ).toHaveLength(2);
  });

  it('marks the span failed and passes the failure on', async () => {
    await expect(traced('build', () => Promise.reject(new Error('lost')))).rejects.toThrow('lost');
    // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- what a library might throw
    await expect(traced('build', () => Promise.reject('lost'))).rejects.toBe('lost');

    const [span, odd] = exporter.getFinishedSpans();
    expect(span?.status.code).toBe(SpanStatusCode.ERROR);
    expect(span?.events.map((event) => event.name)).toEqual(['exception']);
    expect(odd?.status.code).toBe(SpanStatusCode.ERROR);
    expect(odd?.events).toEqual([]);
  });
});
