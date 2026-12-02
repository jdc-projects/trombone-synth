import { execFileSync } from 'node:child_process';

/** Runs a command in the stack's Valkey. */
export function valkey(...command: string[]): string {
  return execFileSync('docker', ['exec', 'trombone-synth-valkey-1', 'valkey-cli', ...command], {
    encoding: 'utf8',
  });
}

/**
 * Forgets every client's renders in the last minute. Every test is the same client, so a test
 * that renders several times would otherwise depend on how many renders the others made.
 */
export function forgetRenderRates(): void {
  const keys = valkey('--scan', '--pattern', 'rate:*').split('\n').filter(Boolean);
  if (keys.length > 0) valkey('DEL', ...keys);
}
