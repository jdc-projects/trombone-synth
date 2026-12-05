import * as Sentry from '@sentry/node';

import { installJsonConsole } from './json-log';
import { sentryOptions } from './sentry-options';

export function setUpServerReporting(): void {
  if (process.env.NODE_ENV === 'production') installJsonConsole();

  const dsn = process.env['SENTRY_DSN'];
  if (!dsn) return;
  Sentry.init({
    dsn,
    release: process.env['APP_VERSION'],
    environment: process.env['SENTRY_ENVIRONMENT'],
    // Tracing belongs to OpenTelemetry.
    enableOpenTelemetrySetup: false,
    enableRuntimeChannelInjection: false,
    ...sentryOptions('web'),
  });
}
