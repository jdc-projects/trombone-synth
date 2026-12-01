import { describe, expect, it } from 'vitest';

import { github } from './github.ts';

function recording() {
  const calls: { url: string; auth: string | null }[] = [];
  const fetcher = (async (url: string, init?: RequestInit) => {
    calls.push({ url, auth: new Headers(init?.headers).get('Authorization') });
    return Promise.resolve(Response.json({ tag_name: 'model-mine-1', assets: [] }));
  }) as typeof fetch;
  return { calls, fetcher };
}

describe('github', () => {
  it('sends the token when it has one', async () => {
    const { calls, fetcher } = recording();

    await github('owner/repo', 'token', fetcher).release('model-mine-1');

    expect(calls).toEqual([
      {
        url: 'https://api.github.com/repos/owner/repo/releases/tags/model-mine-1',
        auth: 'Bearer token',
      },
    ]);
  });

  it('asks anonymously without one, for a public repository', async () => {
    const { calls, fetcher } = recording();

    const release = await github('owner/repo', undefined, fetcher).release('model-mine-1');

    expect(release?.tag_name).toBe('model-mine-1');
    expect(calls[0]?.auth).toBeNull();
  });
});
