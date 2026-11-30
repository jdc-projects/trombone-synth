import { describe, expect, it } from 'vitest';

import { startFor, waitUntil } from './image-start.ts';

describe('startFor', () => {
  it.each([
    ['ghcr.io/owner/repo/api:abc123', 'http://127.0.0.1:3001/api/v1/health'],
    ['trombone-synth/web:scan', 'http://127.0.0.1:3000/'],
  ])('probes %s over HTTP with its own command', (tag, url) => {
    const { probe, command } = startFor(tag);

    expect(probe.join(' ')).toContain(url);
    expect(command).toBeUndefined();
  });

  it('starts the worker on the SDK’s local server, which it can probe', () => {
    const { probe, command } = startFor('ghcr.io/owner/repo/model:abc123');

    expect(command?.slice(-2)).toEqual(['-m', 'trombone_model.serving.local']);
    expect(probe.join(' ')).toContain('http://127.0.0.1:3002/docs');
  });

  it('refuses an image it cannot check, rather than skipping it', () => {
    expect(() => startFor('trombone-synth/worker:scan')).toThrow('No health check');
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
