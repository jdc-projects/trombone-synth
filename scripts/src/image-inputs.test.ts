import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { inputsHash, inputsOf, reaches } from './image-inputs.ts';

const tree =
  (...lines: string[]) =>
  () =>
    lines.join('\n');
const FILE = '100644 blob 1111111111111111111111111111111111111111\tapps/web/src/app/page.tsx';
const OTHER =
  '100644 blob 2222222222222222222222222222222222222222\tpackages/library/src/catalog.ts';

describe('image inputs hash', () => {
  it('is the same whenever the input files are, in any order', () => {
    expect(inputsHash('web', tree(FILE, OTHER))).toBe(inputsHash('web', tree(OTHER, FILE, '')));
    expect(inputsHash('web', tree(FILE))).toMatch(/^[0-9a-f]{16}$/);
  });

  it('changes with any input file, and differs between apps', () => {
    const changed = FILE.replace('1111', '3333');
    expect(inputsHash('web', tree(changed))).not.toBe(inputsHash('web', tree(FILE)));
    expect(inputsHash('api', tree(FILE))).not.toBe(inputsHash('web', tree(FILE)));
  });

  it('asks only for the app’s own and the shared inputs', () => {
    let asked: string[] = [];
    inputsHash('model', (paths) => ((asked = paths), ''));
    expect(asked).toContain('apps/model/');
    expect(asked).toContain('models.lock.json');
    expect(asked).toContain('scripts/src/image-build.ts');
    expect(asked).not.toContain('apps/web/');
  });

  it('lists every path the worker’s Dockerfile copies', () => {
    const copied = [
      ...readFileSync(new URL('../../apps/model/Dockerfile', import.meta.url), 'utf8').matchAll(
        /^COPY (.+) \S+$/gm,
      ),
    ]
      .flatMap(([, sources = '']) => sources.split(/\s+/))
      .filter((source) => !source.startsWith('--'));
    expect(copied.length).toBeGreaterThan(0);
    for (const source of copied) expect(reaches([source], inputsOf('model') ?? [])).toBe(true);
  });

  it('does not rebuild the worker for the deploy’s tooling', () => {
    expect(reaches(['scripts/src/tool.ts'], inputsOf('model') ?? [])).toBe(false);
    expect(reaches(['scripts/src/image-build.ts'], inputsOf('model') ?? [])).toBe(true);
    expect(reaches(['scripts/src/tool.ts'], inputsOf('web') ?? [])).toBe(true);
  });

  it('rebuilds and rescans the app images when a scanner is updated', () => {
    const scanner = ['infra/images/pinned.dockerfile'];
    expect(reaches(scanner, inputsOf('api') ?? [])).toBe(true);
    expect(reaches(scanner, inputsOf('web') ?? [])).toBe(true);
    expect(reaches(scanner, inputsOf('model') ?? [])).toBe(false);
  });

  it('does not rebuild the worker for a change to the API’s contract', () => {
    const worker = inputsOf('model') ?? [];
    expect(reaches(['packages/contracts/generated/openapi.json'], worker)).toBe(false);
    expect(reaches(['packages/contracts/generated/inference-request.schema.json'], worker)).toBe(
      true,
    );
  });

  it('refuses an app it has no inputs for', () => {
    expect(() => inputsHash('new', tree())).toThrow('No inputs');
  });
});
