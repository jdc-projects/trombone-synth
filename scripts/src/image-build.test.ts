import { describe, expect, it } from 'vitest';

import { buildArgs, cacheImage } from './image-build.ts';

describe('buildArgs', () => {
  it('reuses the cache image and writes its own cache inline', () => {
    const args = buildArgs({
      dockerfile: 'apps/web/Dockerfile',
      tags: ['repo/web:abc', 'repo/web:cache'],
      labels: { 'org.opencontainers.image.revision': 'abc' },
      cacheFrom: 'repo/web:cache',
      now: new Date('2026-12-02T23:59:00Z'),
    });

    expect(args).toEqual([
      'build',
      '--load',
      '--file',
      'apps/web/Dockerfile',
      '--build-arg',
      'OS_UPDATES=2026-12-02',
      '--label',
      'org.opencontainers.image.revision=abc',
      '--tag',
      'repo/web:abc',
      '--tag',
      'repo/web:cache',
      '--cache-from',
      'type=registry,ref=repo/web:cache',
      '--cache-to',
      'type=inline',
      '.',
    ]);
  });

  it('builds afresh with no cache image', () => {
    const args = buildArgs({ dockerfile: 'apps/api/Dockerfile', tags: ['api:scan'] });

    expect(args).not.toContain('--cache-from');
    expect(args).not.toContain('--label');
    expect(args.slice(-3)).toEqual(['--cache-to', 'type=inline', '.']);
  });
});

describe('cacheImage', () => {
  it('names the app image tagged cache, in lower case as registries require', () => {
    expect(cacheImage('ghcr.io/JDC-Projects/trombone-synth', 'model')).toBe(
      'ghcr.io/jdc-projects/trombone-synth/model:cache',
    );
  });

  it('names none without a repository, so a local scan builds afresh', () => {
    expect(cacheImage(undefined, 'model')).toBeUndefined();
    expect(cacheImage('', 'model')).toBeUndefined();
  });
});
