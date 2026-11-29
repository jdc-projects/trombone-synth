import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { afterEach, describe, expect, it } from 'vitest';

import { smoke, smokeUntilPassing } from './smoke.ts';

const credentials = { username: 'reviewer', password: 'secret' };
const expected = `Basic ${Buffer.from('reviewer:secret').toString('base64')}`;
let server: Server | undefined;

/** A stand-in edge; `open` paths skip authentication, as a misconfigured route would. */
async function edge(options: { open?: string[]; failFirst?: number } = {}): Promise<string> {
  let refusals = options.failFirst ?? 0;
  server = createServer((request, response) => {
    const path = request.url ?? '';
    const allowed = options.open?.includes(path) || request.headers.authorization === expected;
    if (refusals > 0) {
      refusals -= 1;
      response.statusCode = 503;
    } else if (!allowed) response.statusCode = 401;
    else response.statusCode = path === '/metrics' ? 404 : 200;
    response.end();
  });
  await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
}

afterEach(() => {
  server?.close();
});

describe('smoke', () => {
  it('passes a protected, working deployment', async () => {
    const baseUrl = await edge();

    expect(await smoke({ baseUrl, ...credentials })).toEqual([]);
  });

  it('fails when a route is open to the public', async () => {
    const baseUrl = await edge({ open: ['/api/v1/health'] });

    expect(await smoke({ baseUrl, ...credentials })).toEqual([
      '/api/v1/health without credentials: expected 401, got 200',
    ]);
  });

  it('fails when the credential is not accepted', async () => {
    const baseUrl = await edge();

    const failures = await smoke({ baseUrl, username: 'reviewer', password: 'wrong' });

    expect(failures).toContain('/ with credentials: expected 200, got 401');
  });

  it('reports an unreachable deployment', async () => {
    const failures = await smoke({ baseUrl: 'http://127.0.0.1:1', ...credentials });

    expect(failures).toHaveLength(6);
  });

  it('retries while the edge catches up', async () => {
    const baseUrl = await edge({ failFirst: 4 });

    expect(await smokeUntilPassing({ baseUrl, ...credentials }, 3, 1)).toEqual([]);
  });

  it('still checks the closed routes once the open ones work', async () => {
    const baseUrl = await edge({ open: ['/'] });

    expect(await smokeUntilPassing({ baseUrl, ...credentials }, 3, 1)).toEqual([
      '/ without credentials: expected 401, got 200',
    ]);
  });
});
