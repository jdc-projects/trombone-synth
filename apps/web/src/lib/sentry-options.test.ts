import { describe, expect, it } from 'vitest';

import { sentryOptions } from './sentry-options';

const propagates = (url: string) =>
  sentryOptions.tracePropagationTargets.some((target) => target.test(url));

describe('sentryOptions', () => {
  it('sends the trace with the app’s own API calls only', () => {
    expect(propagates('/api/v1/renders')).toBe(true);
    expect(propagates('/blind-test')).toBe(false);
    expect(propagates('/apiary')).toBe(false);
    expect(propagates('https://elsewhere.example/api/v1/renders')).toBe(false);
  });

  it('sends no request or user content', () => {
    expect(sentryOptions.dataCollection).toEqual({
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      stackFrameVariables: false,
    });
  });
});
