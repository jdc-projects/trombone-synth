import { describe, expect, it } from 'vitest';

import { healthUrl, waitUntil } from './image-start.ts';

describe('healthUrl', () => {
  it.each([
    ['ghcr.io/owner/repo/api:abc123', 'http://127.0.0.1:3001/api/v1/health'],
    ['trombone-synth/web:scan', 'http://127.0.0.1:3000/'],
  ])('knows how to probe %s', (tag, url) => {
    expect(healthUrl(tag)).toBe(url);
  });

  it('refuses an image it cannot check, rather than skipping it', () => {
    expect(() => healthUrl('trombone-synth/worker:scan')).toThrow('No health URL');
  });
});

describe('waitUntil', () => {
  it('keeps asking until the answer is yes', async () => {
    let calls = 0;

    expect(await waitUntil(() => (calls += 1) === 3, 5, 1)).toBe(true);
    expect(calls).toBe(3);
  });

  it('gives up after the last attempt', async () => {
    let calls = 0;

    expect(await waitUntil(() => (calls += 1) === 0, 3, 1)).toBe(false);
    expect(calls).toBe(3);
  });
});
