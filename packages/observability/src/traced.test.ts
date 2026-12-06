import { context, SpanStatusCode, trace } from '@opentelemetry/api';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import {
  InMemorySpanExporter,
  SimpleSpanProcessor,
  TracerProvider,
} from '@opentelemetry/sdk-trace';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { traced } from './traced.ts';

const captured = vi.hoisted(() => [] as unknown[]);
vi.mock(import('@sentry/node'), () => ({
  captureException: (error: unknown) => {
    captured.push(error);
    return '';
  },
}));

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
  captured.length = 0;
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

  it('marks the span failed, reports it when asked, and passes the failure on', async () => {
    const lost = new Error('lost');
    await expect(traced('build', () => Promise.reject(lost), { report: true })).rejects.toBe(lost);
    await expect(
      // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- what a library might throw
      traced('build', () => Promise.reject('gone'), { report: true }),
    ).rejects.toBe('gone');

    const [error, odd] = exporter.getFinishedSpans();
    expect(error?.status).toEqual({ code: SpanStatusCode.ERROR, message: 'Error: lost' });
    expect(odd?.status).toEqual({ code: SpanStatusCode.ERROR, message: 'gone' });
    expect(odd?.events.map((event) => event.name)).toEqual(['exception']);
    expect(captured).toEqual([lost, 'gone']);
  });

  it('leaves the report to the outermost span', async () => {
    const lost = new Error('lost');
    const build = traced(
      'build',
      () => traced('render', () => Promise.reject(lost), { own: true }),
      { report: true },
    );

    await expect(build).rejects.toBe(lost);
    expect(captured).toEqual([lost]);
    expect(exporter.getFinishedSpans().map((span) => span.status.code)).toEqual([
      SpanStatusCode.ERROR,
      SpanStatusCode.ERROR,
    ]);
  });

  it('starts a trace of its own, linked to the one it is in, when asked', async () => {
    await traced('build', async () => {
      await traced('render', call, { own: true });
      await traced('render', call);
    });

    const spans = exporter.getFinishedSpans();
    const build = spans.find((span) => span.name === 'build')?.spanContext();
    const [own, within] = spans.filter((span) => span.name === 'render');
    expect(own?.spanContext().traceId).not.toBe(build?.traceId);
    expect(own?.parentSpanContext).toBeUndefined();
    expect(own?.links.map((link) => link.context.spanId)).toEqual([build?.spanId]);
    expect(within?.spanContext().traceId).toBe(build?.traceId);
    expect(within?.links).toEqual([]);
  });

  it('starts a trace of its own outside any span, with nothing to link', async () => {
    await traced('render', call, { own: true });
    expect(exporter.getFinishedSpans().find((span) => span.name === 'render')?.links).toEqual([]);
  });
});
