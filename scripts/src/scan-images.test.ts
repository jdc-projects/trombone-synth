import { describe, expect, it } from 'vitest';

import { selectImages } from './scan-images.ts';

const ALL = ['apps/api/Dockerfile', 'apps/model/Dockerfile', 'apps/web/Dockerfile'];
const since =
  (...files: string[]) =>
  () =>
    files;

describe('images to scan', () => {
  it('scans every image unless told otherwise', () => {
    expect(selectImages(ALL, undefined, since())).toEqual(ALL);
    expect(selectImages(ALL, 'all', since())).toEqual(ALL);
    expect(selectImages(ALL, 'changed:not-a-commit', since())).toEqual(ALL);
  });

  it('scans none on trunk, where the deploy scans them all', () => {
    expect(selectImages(ALL, 'none', since('apps/api/src/main.ts'))).toEqual([]);
  });

  it.each([
    [['docs/runbooks/recording.md'], []],
    [['apps/web/src/app/page.tsx'], ['apps/web/Dockerfile']],
    [['apps/model/src/trombone_model/serving/handler.py'], ['apps/model/Dockerfile']],
    [
      ['apps/model/models/professional/manifest.json'],
      ['apps/api/Dockerfile', 'apps/model/Dockerfile'],
    ],
    [['packages/library/src/catalog.ts'], ['apps/api/Dockerfile', 'apps/web/Dockerfile']],
    [['packages/contracts/generated/inference-request.schema.json'], ALL],
    [['packages/contracts/generated/openapi.json'], ['apps/api/Dockerfile', 'apps/web/Dockerfile']],
    [['package-lock.json'], ['apps/api/Dockerfile', 'apps/web/Dockerfile']],
    [['models.lock.json'], ['apps/api/Dockerfile', 'apps/model/Dockerfile']],
    [['recordings/test/open_low-tide.flac'], ['apps/api/Dockerfile']],
    [['recordings/open/open_01_long-tones-pp.flac'], []],
    [['scripts/src/tool.ts'], ['apps/api/Dockerfile', 'apps/web/Dockerfile']],
    [['scripts/src/release.ts'], ['apps/api/Dockerfile', 'apps/web/Dockerfile']],
    [['scripts/src/image-build.ts'], ALL],
    [['.dockerignore'], ALL],
  ])('for a change to %j, scans %j', (changed, scanned) => {
    expect(selectImages(ALL, 'changed:0123abc', since(...changed))).toEqual(scanned);
  });

  it('always scans an image whose inputs it does not know', () => {
    const dockerfiles = [...ALL, 'apps/new/Dockerfile'];
    expect(selectImages(dockerfiles, 'changed:0123abc', since('README.md'))).toEqual([
      'apps/new/Dockerfile',
    ]);
  });
});
