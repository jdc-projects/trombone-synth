/** The scheduled backstop: terminate any project pod that outlived its deadline. */
import type { Pod, Runpod } from '../runpod.ts';
import { BALANCE_FLOOR, FULL_DEADLINE_MS, POD_PREFIX } from './launch.ts';

/** USD: below this the balance needs attention (docs/specs/operations/budget.md#thresholds). */
const BALANCE_WARNING = 170;

// A pod terminating itself at its deadline is given this long to finish doing so.
const GRACE_MS = 2 * 60_000;

/** The longest any run may take: the longest variant's full-run deadline. */
const LONGEST_MS = Math.max(...Object.values(FULL_DEADLINE_MS));

/** When `pod` must be gone: its own deadline, or the longest a run may take if it has none. */
export function deadline(pod: Pod): number {
  const own = Number(pod.env?.TROMBONE_DEADLINE) * 1000;
  return Number.isFinite(own) && own > 0 ? own : Date.parse(pod.createdAt) + LONGEST_MS;
}

export function overdue(pod: Pod, now: number): boolean {
  return (
    pod.name.startsWith(POD_PREFIX) && pod.status !== 'TERMINATED' && now > deadline(pod) + GRACE_MS
  );
}

/** Terminates every overdue project pod and returns their ids. */
export async function reap(
  runpod: Runpod,
  now: number,
  log: (line: string) => void,
): Promise<string[]> {
  const late = (await runpod.pods()).filter((pod) => overdue(pod, now));
  const failures: string[] = [];
  for (const pod of late) {
    log(`Terminating ${pod.name} (${pod.id}), due by ${new Date(deadline(pod)).toISOString()}`);
    // One pod that cannot be terminated must not keep the others billing.
    await runpod.terminate(pod.id).catch((error: unknown) => {
      failures.push(`${pod.id}: ${(error as Error).message}`);
    });
  }
  if (late.length === 0) log('No overdue pods');
  if (failures.length > 0) throw new Error(`Could not terminate ${failures.join('; ')}`);
  return late.map((pod) => pod.id);
}

/** What is wrong with the balance, if anything, by the budget's thresholds. */
export function balanceWarning(balance: number): string | undefined {
  if (balance < BALANCE_FLOOR) {
    return `Critical: the Runpod balance is $${balance.toFixed(2)}, below $${BALANCE_FLOOR.toString()}; training refuses to start`;
  }
  if (balance < BALANCE_WARNING) {
    return `Warning: the Runpod balance is $${balance.toFixed(2)}, below $${BALANCE_WARNING.toString()}`;
  }
  return undefined;
}
