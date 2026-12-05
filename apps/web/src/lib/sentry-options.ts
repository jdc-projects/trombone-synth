/**
 * Shared by server and browser: errors only, with no request or user content. Both report to the
 * app's one Sentry project, told apart by their `component` tag.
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
