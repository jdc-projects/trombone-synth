/**
 * Scan findings accepted in .trivyignore.yaml, each only until it expires
 * (docs/specs/development/workflow.md#accepted-vulnerabilities). Pull requests and deploys scan
 * an image only when its inputs change, so an expiry alone fails neither: the weekly check
 * (.github/workflows/pins.yml) runs this and fails once one has expired.
 *
 * tool.ts reads only the file's name from here, and runs where no dependencies are installed, so
 * the YAML parser is loaded only when the file is read.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { repoRoot } from './repo.ts';

export const IGNORE_FILE = '.trivyignore.yaml';

/** How far ahead an acceptance may expire. */
export const MAX_DAYS = 30;

export interface Accepted {
  id?: unknown;
  purls?: unknown;
  statement?: unknown;
  expired_at?: unknown;
}

const DAY = 24 * 60 * 60 * 1000;

/** The accepted findings in the repository's ignore file. */
export async function accepted(): Promise<Accepted[]> {
  const { parse } = await import('yaml');
  const file = parse(readFileSync(path.join(repoRoot, IGNORE_FILE), 'utf8')) as {
    vulnerabilities?: Accepted[] | null;
  } | null;
  return file?.vulnerabilities ?? [];
}

const isText = (value: unknown): value is string => typeof value === 'string' && !!value.trim();

/** What is wrong with the entry's fields, apart from its expiry. */
function fieldProblems(entry: Accepted): string[] {
  return [
    typeof entry.id === 'string' && /^\S+$/.test(entry.id) ? '' : 'needs an id',
    Array.isArray(entry.purls) && entry.purls.length > 0
      ? ''
      : 'needs purls naming the packages it covers',
    isText(entry.statement) ? '' : 'needs a statement saying why it is safe',
  ].filter(Boolean);
}

/** What is wrong with the entry's expiry on `today`, if anything. */
function expiryProblem(entry: Accepted, today: Date): string | undefined {
  const days = (Date.parse(String(entry.expired_at)) - today.getTime()) / DAY;
  if (Number.isNaN(days)) return 'needs an expired_at date';
  if (days <= 0) return 'has expired; upgrade, or renew it';
  if (days > MAX_DAYS) return `expires more than ${String(MAX_DAYS)} days ahead`;
  return undefined;
}

/** What is wrong with each entry on `today`: none when every one is sound and unexpired. */
export function problems(entries: Accepted[], today: Date): string[] {
  return entries.flatMap((entry) => {
    const name = isText(entry.id) ? entry.id : '(no id)';
    const expiry = expiryProblem(entry, today);
    return [...fieldProblems(entry), ...(expiry ? [expiry] : [])].map(
      (problem) => `${name}: ${problem}`,
    );
  });
}

if (import.meta.main) {
  const found = problems(await accepted(), new Date());
  for (const problem of found) console.log(problem);
  if (found.length > 0) process.exit(1);
}
