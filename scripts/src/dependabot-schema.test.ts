import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

import { dependabotErrors } from './dependabot-schema.ts';
import { repoRoot } from './repo.ts';

describe("Dependabot's configuration", () => {
  it('passes the schema', () => {
    const config: unknown = parse(
      readFileSync(path.join(repoRoot, '.github/dependabot.yml'), 'utf8'),
    );
    expect(dependabotErrors(config)).toEqual([]);
  });

  it('names the first thing the schema rejects', () => {
    const errors = dependabotErrors({ version: 2, updates: [{ 'package-ecosystem': 'npm' }] });
    expect(errors).toEqual(["/updates/0 must have required property 'schedule'"]);
  });
});
