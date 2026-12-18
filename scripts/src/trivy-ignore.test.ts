import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

import { repoRoot } from './repo.ts';

interface Accepted {
  id?: string;
  statement?: string;
  expired_at?: string;
}

const DAY = 24 * 60 * 60 * 1000;
// docs/specs/development/workflow.md#accepted-vulnerabilities
const MAX_DAYS = 30;

const accepted =
  (
    parse(readFileSync(path.join(repoRoot, '.trivyignore.yaml'), 'utf8')) as {
      vulnerabilities?: Accepted[] | null;
    }
  ).vulnerabilities ?? [];

describe('accepted vulnerabilities', () => {
  it.each(accepted.map((entry) => [entry.id ?? '(no id)', entry] as const))(
    `%s says why and expires within ${String(MAX_DAYS)} days`,
    (_, entry) => {
      expect(entry.id).toMatch(/^\S+$/);
      expect(entry.statement?.trim()).toBeTruthy();
      const expires = Date.parse(String(entry.expired_at));
      expect(expires).not.toBeNaN();
      expect(expires - Date.now()).toBeLessThanOrEqual(MAX_DAYS * DAY);
    },
  );
});
