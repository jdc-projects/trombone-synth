import { context, trace } from '@opentelemetry/api';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import {
  InMemorySpanExporter,
  SimpleSpanProcessor,
  TracerProvider,
} from '@opentelemetry/sdk-trace';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { nameRequest } from './routes.ts';

const exporter = new InMemorySpanExporter();
const provider = new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter })] });

beforeAll(() => {
  context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
  trace.setGlobalTracerProvider(provider);
});

afterAll(() => {
  trace.disable();
  context.disable();
});

/** The span a request makes, given the route it matched. */
function requestSpan(route: string | undefined) {
  exporter.reset();
  trace.getTracer('test').startActiveSpan('GET', (span) => {
    nameRequest('GET', route);
    span.end();
  });
  return exporter.getFinishedSpans()[0];
}

describe('nameRequest', () => {
  it('names the request’s span after its route', () => {
    const span = requestSpan('/api/v1/renders/:id');

    expect(span?.name).toBe('GET /api/v1/renders/:id');
    expect(span?.attributes['http.route']).toBe('/api/v1/renders/:id');
  });

  it('leaves a request that matched no route as it is', () => {
    const span = requestSpan(undefined);

    expect(span?.name).toBe('GET');
    expect(span?.attributes).not.toHaveProperty('http.route');
  });

  it('does nothing outside a span', () => {
    expect(() => {
      nameRequest('GET', '/api/v1/melodies');
    }).not.toThrow();
  });
});
