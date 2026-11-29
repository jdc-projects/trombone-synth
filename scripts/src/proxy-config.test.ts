import { describe, expect, it } from 'vitest';

import routes from '../../infra/routing/routes.json' with { type: 'json' };
import { proxyConfig } from './proxy-config.ts';

describe('local proxy routing', () => {
  const { routers, services } = proxyConfig(routes, 'host').http;

  it('gives the API precedence over the catch-all web route', () => {
    expect(routers['api']?.priority).toBeGreaterThan(routers['web']?.priority ?? Infinity);
  });

  it('sends every router to a service of the same name', () => {
    expect(Object.keys(services)).toEqual(Object.keys(routers));
  });
});
