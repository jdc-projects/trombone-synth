import { existsSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { PINS, stale, type Pin } from './pins.ts';
import { repoRoot } from './repo.ts';

const pin = (checked: string): Pin => ({ what: checked, files: ['x'], checked });

describe('manual pins', () => {
  it('reports only pins confirmed longer ago than allowed, with their age', () => {
    const today = new Date('2027-03-01T12:00:00Z');
    const pins = [pin('2026-12-01'), pin('2026-11-30'), pin('2027-02-01')];
    expect(stale(pins, today, 90)).toEqual([[pins[1], 91]]);
  });

  it('rejects a date it cannot read', () => {
    expect(() => stale([pin('soon')], new Date())).toThrow('"soon" is not a date');
  });

  it('lists only files that exist', () => {
    const files = PINS.flatMap(({ files }) => files);
    expect(files.filter((file) => !existsSync(path.join(repoRoot, file)))).toEqual([]);
  });
});
