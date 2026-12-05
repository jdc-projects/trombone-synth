import { trace } from '@opentelemetry/api';

/**
 * Names the request's span after its route, as `GET /api/v1/renders/:id`: no instrumentation does
 * for this server (the Nest one stops short of Nest 12), and Sentry names transactions by it.
 */
export function nameRequest(method: string, route: string | undefined): void {
  if (!route) return;
  const span = trace.getActiveSpan();
  span?.updateName(`${method} ${route}`);
  span?.setAttribute('http.route', route);
}
