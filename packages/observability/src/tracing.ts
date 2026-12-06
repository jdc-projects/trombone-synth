import { SpanKind } from '@opentelemetry/api';
import { ParentBasedSampler, SamplingDecision } from '@opentelemetry/sdk-trace';
import { ATTR_USER_AGENT_ORIGINAL } from '@opentelemetry/semantic-conventions';
import { getOtlpTracesEndpoint } from '@sentry/node';

/** Where an OTLP span exporter sends spans, and with what headers. */
export interface SpanTarget {
  url: string;
  headers?: Record<string, string>;
}

/**
 * Every component's spans go to the cluster's collector, which passes them on to Tempo, and to
 * Sentry, where its errors attach to them: each where configured, so locally to neither.
 */
export function spanTargets(env: NodeJS.ProcessEnv): SpanTarget[] {
  const collector = env['OTEL_EXPORTER_OTLP_ENDPOINT'];
  const dsn = env['SENTRY_DSN'];
  const sentry = dsn ? getOtlpTracesEndpoint(dsn) : undefined;
  return [
    ...(collector ? [{ url: `${collector.replace(/\/$/, '')}/v1/traces` }] : []),
    ...(sentry ? [sentry] : []),
  ];
}

/** Clients that ask every few seconds and say nothing: Kubernetes probes and metrics scrapes. */
const ROUTINE = ['kube-probe/', 'Prometheus/'];

/**
 * The web server's probe path. Next's own span is its request's first, as its HTTP server is loaded
 * before tracing starts, and it carries the path but not the user agent.
 */
const PROBE_PATHS = new Set(['/health']);

/** A request target's path, without its query or a trailing slash. */
const path = (target: unknown): string =>
  String(target)
    .replace(/[?#].*$/, '')
    .replace(/(.)\/$/, '$1');

/** Whether an incoming request is routine, by its user agent, so not traced. */
export const routine = (userAgent: unknown): boolean =>
  typeof userAgent === 'string' && ROUTINE.some((client) => userAgent.startsWith(client));

/**
 * Samples every trace but a routine request's. Its request span is started unsampled rather than
 * not started, so the spans under it, such as Next's, are dropped with it instead of each starting
 * a trace of its own; spans with a parent follow it.
 */
export const sampler = new ParentBasedSampler({
  root: {
    shouldSample: (_context, _traceId, _name, kind, attributes) => ({
      decision:
        kind === SpanKind.SERVER &&
        (routine(attributes[ATTR_USER_AGENT_ORIGINAL]) ||
          PROBE_PATHS.has(path(attributes['http.target'])))
          ? SamplingDecision.NOT_RECORD
          : SamplingDecision.RECORD_AND_SAMPLED,
    }),
    toString: () => 'RoutineRequestsSampler',
  },
});
