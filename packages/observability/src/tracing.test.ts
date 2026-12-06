import { context, SpanKind, trace } from '@opentelemetry/api';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import {
  InMemorySpanExporter,
  SimpleSpanProcessor,
  TracerProvider,
} from '@opentelemetry/sdk-trace';
import { ATTR_USER_AGENT_ORIGINAL } from '@opentelemetry/semantic-conventions';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { routine, sampler, spanTargets } from './tracing.ts';

const DSN = 'https://abc123@sentry.test/42';

describe('spanTargets', () => {
  it('sends nowhere without a collector or a DSN', () => {
    expect(spanTargets({})).toEqual([]);
    expect(spanTargets({ OTEL_EXPORTER_OTLP_ENDPOINT: '', SENTRY_DSN: '' })).toEqual([]);
  });

  it('sends to the collector’s traces path', () => {
    for (const endpoint of ['http://collector:4318', 'http://collector:4318/']) {
      expect(spanTargets({ OTEL_EXPORTER_OTLP_ENDPOINT: endpoint })).toEqual([
        { url: 'http://collector:4318/v1/traces' },
      ]);
    }
  });

  it('sends to the collector and to the Sentry project’s OTLP endpoint', () => {
    const [collector, sentry] = spanTargets({
      OTEL_EXPORTER_OTLP_ENDPOINT: 'http://collector:4318',
      SENTRY_DSN: DSN,
    });

    expect(collector).toEqual({ url: 'http://collector:4318/v1/traces' });
    expect(sentry?.url).toMatch(
      /^https:\/\/sentry.test\/api\/42\/integration\/otlp\/v1\/traces\/?$/,
    );
    expect(JSON.stringify(sentry?.headers)).toContain('abc123');
  });

  it('ignores a DSN it cannot read', () => {
    expect(spanTargets({ SENTRY_DSN: 'not a dsn' })).toEqual([]);
  });
});

describe('routine', () => {
  it.each(['kube-probe/1.36', 'Prometheus/3.9.0'])('passes over %s', (agent) => {
    expect(routine(agent)).toBe(true);
  });

  it.each([['Mozilla/5.0 (kube-probe/1.36)'], [undefined], [['kube-probe/1.36']], [''], [1]])(
    'traces %j',
    (agent) => {
      expect(routine(agent)).toBe(false);
    },
  );
});

describe('sampler', () => {
  const exporter = new InMemorySpanExporter();
  const tracer = new TracerProvider({
    sampler,
    spanProcessors: [new SimpleSpanProcessor({ exporter })],
  }).getTracer('test');

  beforeAll(() => {
    context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
  });

  afterAll(() => {
    context.disable();
  });

  /** The names of the spans kept from a request by `agent` with a span (Next's) under it. */
  function kept(agent: string, kind = SpanKind.SERVER): string[] {
    exporter.reset();
    const request = tracer.startSpan('GET', {
      kind,
      attributes: { [ATTR_USER_AGENT_ORIGINAL]: agent },
    });
    context.with(trace.setSpan(context.active(), request), () => {
      tracer.startSpan('GET /').end();
    });
    request.end();
    return exporter.getFinishedSpans().map((span) => span.name);
  }

  it('drops a probe’s request and the spans under it', () => {
    expect(kept('kube-probe/1.36')).toEqual([]);
    expect(kept('Prometheus/3.13.2')).toEqual([]);
  });

  it('drops a request to the web server’s probe path, as Next names it', () => {
    exporter.reset();
    tracer
      .startSpan('GET', { kind: SpanKind.SERVER, attributes: { 'http.target': '/health' } })
      .end();
    for (const target of ['/health?probe=1', '/health/']) {
      tracer
        .startSpan('GET', { kind: SpanKind.SERVER, attributes: { 'http.target': target } })
        .end();
    }
    tracer.startSpan('GET', { kind: SpanKind.SERVER, attributes: { 'http.target': '/' } }).end();
    expect(exporter.getFinishedSpans().map((span) => span.attributes['http.target'])).toEqual([
      '/',
    ]);
  });

  it('keeps everyone else’s, and the app’s own calls whoever their client is', () => {
    expect(kept('Mozilla/5.0')).toEqual(['GET /', 'GET']);
    expect(kept('kube-probe/1.36', SpanKind.CLIENT)).toEqual(['GET /', 'GET']);
  });

  it('names itself in the SDK’s diagnostics', () => {
    expect(sampler.toString()).toContain('RoutineRequestsSampler');
  });
});
