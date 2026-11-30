/** The scheduled backstop: terminate any project pod that outlived its deadline. */
import type { Pod, Runpod } from '../runpod.ts';
import { KINDS, POD_PREFIX } from './launch.ts';

// A pod terminating itself at its deadline is given this long to finish doing so.
const GRACE_MS = 2 * 60_000;

/** When `pod` must be gone: its own deadline, or the longest a run may take if it has none. */
export function deadline(pod: Pod): number {
  const own = Number(pod.env?.TROMBONE_DEADLINE) * 1000;
  return Number.isFinite(own) && own > 0 ? own : Date.parse(pod.createdAt) + KINDS.full.deadlineMs;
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
