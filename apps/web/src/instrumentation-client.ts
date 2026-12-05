import * as Sentry from '@sentry/browser';

import { sentryOptions } from './lib/sentry-options';

// The DSN arrives in the page rather than in the bundle, so one build works everywhere.
const {
  sentryDsn: dsn,
  sentryRelease: release,
  sentryEnvironment: environment,
} = document.documentElement.dataset;
if (dsn) {
  Sentry.init({
    dsn,
    release,
    environment,
    ...sentryOptions,
    integrations: [Sentry.browserTracingIntegration()],
  });
}
