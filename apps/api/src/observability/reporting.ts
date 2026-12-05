import * as Sentry from '@sentry/node';

import { type Component, sentryOptions } from './sentry-options.ts';

/** Reports this process's errors to Sentry, as `component`, where a DSN is configured. */
export function startReporting(component: Component): void {
  const options = sentryOptions(process.env, component);
  if (options) Sentry.init(options);
}
