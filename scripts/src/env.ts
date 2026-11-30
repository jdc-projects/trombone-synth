/** Local secrets from `.env` (see `.env.example`); in CI they arrive as environment variables. */
import { existsSync } from 'node:fs';
import path from 'node:path';

import { repoRoot } from './repo.ts';

export function loadEnv(): void {
  const file = path.join(repoRoot, '.env');
  if (existsSync(file)) process.loadEnvFile(file);
}

export function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set: see .env.example`);
  return value;
}
