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
    expect(asked).toContain('scripts/src/release.ts');
    expect(asked).not.toContain('apps/web/');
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
