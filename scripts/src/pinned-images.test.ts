import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { parsePinned, pinnedImage, throughMirror } from './pinned-images.ts';
import { repoRoot } from './repo.ts';

const read = (file: string) => readFileSync(path.join(repoRoot, file), 'utf8');
/** The first capture of `pattern` in `file`. */
const find = (file: string, pattern: RegExp) => pattern.exec(read(file))?.[1];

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

  // Dependabot moves the worker's uv; CI and the training pod must follow it in the same change.
  it('runs one uv everywhere', () => {
    const worker = find('apps/model/Dockerfile', /^FROM ghcr\.io\/astral-sh\/uv:([\d.]+)@/m);
    expect(worker).toMatch(/^\d+\.\d+\.\d+$/);
    expect(find('.github/actions/setup/action.yml', /version: ([\d.]+)/)).toBe(worker);
    expect(find('apps/model/pod/train.sh', /^uv_version=([\d.]+)$/m)).toBe(worker);
  });

  // Dependabot moves each in its own pull request; the tests must run what is deployed.
  it('runs the deployed Postgres version locally', () => {
    const deployed = /postgresql:([\d.]+)-/.exec(pinnedImage('database'))?.[1];
    expect(deployed).toMatch(/^\d+\.\d+$/);
    expect(find('infra/compose.yaml', /\/postgres:([\d.]+)-/)).toBe(deployed);
  });
});
