import { describe, expect, it } from 'vitest';

import type { Pod, Runpod } from '../runpod.ts';
import { balanceWarning, deadline, overdue, reap } from './reap.ts';

const NOW = Date.parse('2026-11-30T10:00:00Z');

function pod(overrides: Partial<Pod> = {}): Pod {
  return {
    id: 'pod1',
    name: 'trombone-synth-train-professional',
    status: 'RUNNING',
    cost: 0.69,
    createdAt: new Date(NOW - 60_000).toISOString(),
    env: { TROMBONE_DEADLINE: String(NOW / 1000 + 600) },
    ...overrides,
  };
}

function fake(pods: Pod[]): { runpod: Runpod; terminated: string[] } {
  const terminated: string[] = [];
  const runpod = {
    pods: () => Promise.resolve(pods),
    terminate: (id: string) => {
      terminated.push(id);
      return Promise.resolve();
    },
  } as unknown as Runpod;
  return { runpod, terminated };
}

describe('reap', () => {
  it('terminates project pods past their deadline, stopped ones too', async () => {
    const late = { env: { TROMBONE_DEADLINE: String(NOW / 1000 - 600) } };
    const { runpod, terminated } = fake([
      pod({ id: 'late', ...late }),
      pod({ id: 'stopped', status: 'EXITED', ...late }),
      pod({ id: 'early' }),
      pod({ id: 'gone', status: 'TERMINATED', ...late }),
      pod({ id: 'other', name: 'someone-elses-pod', ...late }),
    ]);

    expect(await reap(runpod, NOW, () => undefined)).toEqual(['late', 'stopped']);
    expect(terminated).toEqual(['late', 'stopped']);
  });

  it('gives a pod a little time to terminate itself at its deadline', () => {
    const due = pod({ env: { TROMBONE_DEADLINE: String(NOW / 1000) } });

    expect(overdue(due, NOW + 60_000)).toBe(false);
    expect(overdue(due, NOW + 3 * 60_000)).toBe(true);
  });

  it('falls back to the longest run when a pod has no deadline', () => {
    const bare = pod({ env: {} });

    // The larger and longer variant may run 9 h; no healthy pod is cut short.
    expect(deadline(bare)).toBe(Date.parse(bare.createdAt) + 9 * 3_600_000);
  });

  it('carries on past a pod it cannot terminate, then fails', async () => {
    const late = { env: { TROMBONE_DEADLINE: String(NOW / 1000 - 600) } };
    const terminated: string[] = [];
    const runpod = {
      pods: () => Promise.resolve([pod({ id: 'stuck', ...late }), pod({ id: 'next', ...late })]),
      terminate: (id: string) => {
        if (id === 'stuck') return Promise.reject(new Error('Runpod answered 409'));
        terminated.push(id);
        return Promise.resolve();
      },
    } as unknown as Runpod;

    await expect(reap(runpod, NOW, () => undefined)).rejects.toThrow('stuck: Runpod answered 409');
    expect(terminated).toEqual(['next']);
  });

  it('says when there was nothing to do', async () => {
    const lines: string[] = [];
    await reap(fake([pod()]).runpod, NOW, (line) => lines.push(line));

    expect(lines).toEqual(['No overdue pods']);
  });

  it('warns below $170 and is critical below $150', () => {
    expect(balanceWarning(180)).toBeUndefined();
    expect(balanceWarning(169.99)).toMatch(/^Warning: .*\$169\.99/);
    expect(balanceWarning(149)).toMatch(/^Critical: .*training refuses to start/);
  });
});
