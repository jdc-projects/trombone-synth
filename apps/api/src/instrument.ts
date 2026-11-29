// Imported first by main.ts so startup failures are reported too.
import * as Sentry from '@sentry/node';

import { sentryOptions } from './observability/sentry-options.ts';

const options = sentryOptions(process.env);
if (options) Sentry.init(options);
