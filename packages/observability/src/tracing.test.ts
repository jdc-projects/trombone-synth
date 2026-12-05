import { describe, expect, it } from 'vitest';

import { routine, spanTargets } from './tracing.ts';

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

  it.each([['Mozilla/5.0 (kube-probe/1.36)'], [undefined], [['kube-probe/1.36']], ['']])(
    'traces %j',
    (agent) => {
      expect(routine(agent)).toBe(false);
    },
  );
});
