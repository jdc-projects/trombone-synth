import * as Sentry from '@sentry/browser';

import { sentryOptions } from './lib/sentry-options';

// The DSN arrives in the page rather than in the bundle, so one build works everywhere.
const dsn = document.documentElement.dataset['sentryDsn'];
if (dsn) Sentry.init({ dsn, ...sentryOptions });
