/**
 * The browser's: errors only, with no request or user content, tagged to tell them apart in the
 * shared project (docs/specs/operations/observability.md). The web server's are in
 * `@trombone-synth/observability`.
 */
export const sentryOptions = (component: 'browser') => ({
  initialScope: { tags: { component } },
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: false,
    httpBodies: [],
    urlQueryParams: false,
    stackFrameVariables: false,
  },
});
