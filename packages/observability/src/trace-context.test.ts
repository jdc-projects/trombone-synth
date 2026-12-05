import { context, trace, TraceFlags } from '@opentelemetry/api';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { traceContext } from './trace-context.ts';

beforeAll(() => {
  context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
});

afterAll(() => {
  context.disable();
});

const TRACE = '0af7651916cd43dd8448eb211c80319c';
const SPAN = 'b7ad6b7169203331';

/** `traceContext()` within a span of the given ids and flags. */
const within = (traceId: string, traceFlags: TraceFlags) =>
  context.with(
    trace.setSpanContext(context.active(), { traceId, spanId: SPAN, traceFlags }),
    traceContext,
  );

describe('traceContext', () => {
  it('gives the active span as sentry-trace', () => {
    expect(within(TRACE, TraceFlags.SAMPLED)).toEqual({ sentryTrace: `${TRACE}-${SPAN}-1` });
  });

  it('says when the span is not sampled', () => {
    expect(within(TRACE, TraceFlags.NONE)).toEqual({ sentryTrace: `${TRACE}-${SPAN}-0` });
  });

  it('gives nothing outside a span, or for an invalid one', () => {
    expect(traceContext()).toBeUndefined();
    expect(within('0'.repeat(32), TraceFlags.SAMPLED)).toBeUndefined();
  });
});
