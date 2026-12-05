/**
 * The browser's: no request or user content, tagged to tell its events apart in the shared project
 * (docs/specs/operations/observability.md). The web server's are in `@trombone-synth/observability`.
 */
export const sentryOptions = {
  initialScope: { tags: { component: 'browser' } },
  // Every page load and navigation, as the server traces every request.
  tracesSampleRate: 1,
  // The trace goes with the app's own API calls, as the W3C header the API's OpenTelemetry reads,
  // and with nothing else.
  tracePropagationTargets: [/^\/api\//],
  propagateTraceparent: true,
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: false,
    httpBodies: [],
    urlQueryParams: false,
    stackFrameVariables: false,
  },
};
