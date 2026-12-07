/**
 * Check .github/dependabot.yml against SchemaStore's schema for it, kept in scripts/schemas/
 * (from https://www.schemastore.org/dependabot-2.0.json; refresh it when Dependabot adds options).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { Ajv } from 'ajv';
import { parse } from 'yaml';

import { repoRoot } from './repo.ts';

/** The schema's complaints about `config`, or none. */
export function dependabotErrors(config: unknown): string[] {
  const schema: unknown = JSON.parse(
    readFileSync(path.join(repoRoot, 'scripts/schemas/dependabot-2.0.json'), 'utf8'),
  );
  const validate = new Ajv({ strict: false }).compile(schema as object);
  if (validate(config)) return [];
  return (validate.errors ?? []).map(
    ({ instancePath, message }) => `${instancePath || '/'} ${message ?? 'is invalid'}`,
  );
}

if (import.meta.main) {
  const file = path.join(repoRoot, '.github/dependabot.yml');
  const errors = dependabotErrors(parse(readFileSync(file, 'utf8')));
  for (const error of errors) console.error(`.github/dependabot.yml: ${error}`);
  if (errors.length > 0) process.exit(1);
}
