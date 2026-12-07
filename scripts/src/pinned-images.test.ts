import { describe, expect, it } from 'vitest';

import { parsePinned, pinnedImage, throughMirror } from './pinned-images.ts';

describe('pinned images', () => {
  it('reads each stage name and its image, ignoring comments', () => {
    const text = [
      '# FROM commented/out:1 AS ignored',
      'FROM mirror.gcr.io/a/tool:1.2@sha256:abc AS tool',
      '',
      'FROM ghcr.io/b/other:3 AS other',
    ].join('\n');
    expect([...parsePinned(text)]).toEqual([
      ['tool', 'mirror.gcr.io/a/tool:1.2@sha256:abc'],
      ['other', 'ghcr.io/b/other:3'],
    ]);
  });

  it('pins every image the scripts and the database use, by digest', () => {
    for (const name of [
      'actionlint',
      'hadolint',
      'lychee',
      'gitleaks',
      'zizmor',
      'checkov',
      'trivy',
      'training',
      'database',
    ]) {
      expect(pinnedImage(name)).toMatch(/^\S+:\S+@sha256:[0-9a-f]{64}$/);
    }
  });

  it('names a missing image', () => {
    expect(() => pinnedImage('nothing')).toThrow('pins no image named "nothing"');
  });

  it('pulls Docker Hub images through the mirror, and others directly', () => {
    expect(throughMirror('docker.io/rhysd/actionlint:1@sha256:abc')).toBe(
      'mirror.gcr.io/rhysd/actionlint:1@sha256:abc',
    );
    expect(throughMirror('ghcr.io/zizmorcore/zizmor:1')).toBe('ghcr.io/zizmorcore/zizmor:1');
  });
});
