import type { NodeOptions } from '@sentry/node';

/** What reports to the one Sentry project, told apart by its `component` tag. */
export type Component = 'api' | 'listening-pool';

/** Error reporting only, and only where a DSN is configured: tracing belongs to OpenTelemetry. */
export function sentryOptions(
  env: NodeJS.ProcessEnv,
  component: Component,
): NodeOptions | undefined {
  const dsn = env['SENTRY_DSN'];
  if (!dsn) return undefined;
  return {
    dsn,
    release: env['APP_VERSION'],
    environment: env['SENTRY_ENVIRONMENT'],
    initialScope: { tags: { component } },
    enableOpenTelemetrySetup: false,
    enableRuntimeChannelInjection: false,
    // Requests carry uploads and credentials, so none of their content is sent.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      stackFrameVariables: false,
    },
  };
}
