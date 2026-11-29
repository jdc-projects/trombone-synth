import type { NodeOptions } from '@sentry/node';

/** Error reporting only, and only where a DSN is configured: tracing belongs to OpenTelemetry. */
export function sentryOptions(env: NodeJS.ProcessEnv): NodeOptions | undefined {
  const dsn = env['SENTRY_DSN'];
  if (!dsn) return undefined;
  return {
    dsn,
    release: env['APP_VERSION'],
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
