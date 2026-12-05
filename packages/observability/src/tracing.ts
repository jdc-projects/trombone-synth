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

/** Whether an incoming request is routine, by its user agent, so not traced. */
export const routine = (userAgent: string | string[] | undefined): boolean =>
  typeof userAgent === 'string' && ROUTINE.some((client) => userAgent.startsWith(client));
