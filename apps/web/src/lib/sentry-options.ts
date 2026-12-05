/**
 * Shared by server and browser: errors only, with no request or user content, tagged to tell them
 * apart in the shared project (docs/specs/operations/observability.md).
 */
export const sentryOptions = (component: 'web' | 'browser') => ({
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
