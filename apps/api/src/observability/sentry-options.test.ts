import { describe, expect, it } from 'vitest';

import { sentryOptions } from './sentry-options.ts';

describe('sentryOptions', () => {
  it('leaves Sentry off without a DSN', () => {
    expect(sentryOptions({})).toBeUndefined();
    expect(sentryOptions({ SENTRY_DSN: '' })).toBeUndefined();
  });

  it('reports errors without request content and without its own tracing', () => {
    const options = sentryOptions({ SENTRY_DSN: 'https://key@sentry.test/1', APP_VERSION: 'abc' });

    expect(options).toMatchObject({
      dsn: 'https://key@sentry.test/1',
      release: 'abc',
      enableOpenTelemetrySetup: false,
      dataCollection: { cookies: false, httpHeaders: false, httpBodies: [] },
    });
    expect(options).not.toHaveProperty('tracesSampleRate');
  });
});
