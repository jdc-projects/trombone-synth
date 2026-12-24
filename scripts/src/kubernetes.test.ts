import { describe, expect, it } from 'vitest';

import { type Deployment, isRolledOut } from './kubernetes.ts';

const deployment = (status: Deployment['status']): Deployment => ({
  metadata: { generation: 7 },
  spec: { replicas: 2 },
  status: {
    observedGeneration: 7,
    replicas: 2,
    updatedReplicas: 2,
    availableReplicas: 2,
    ...status,
  },
});

describe('isRolledOut', () => {
  it('takes a deployment whose replicas are all updated and available', () => {
    expect(isRolledOut(deployment({}))).toBe(true);
  });

  it.each<[string, Deployment['status']]>([
    ['a change the cluster has not seen', { observedGeneration: 6 }],
    ['an old replica still there', { replicas: 3 }],
    ['a replica not updated', { updatedReplicas: 1 }],
    ['a replica not available', { availableReplicas: 1 }],
  ])('refuses %s', (_, status) => {
    expect(isRolledOut(deployment(status))).toBe(false);
  });

  it('refuses a deployment with no status yet', () => {
    expect(isRolledOut({ ...deployment({}), status: {} })).toBe(false);
  });
});
