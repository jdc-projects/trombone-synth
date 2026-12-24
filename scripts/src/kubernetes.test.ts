import { describe, expect, it } from 'vitest';

import { access, type Deployment, isRolledOut } from './kubernetes.ts';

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

describe('access', () => {
  const base64 = (text: string) => Buffer.from(text).toString('base64');
  const kubeconfig = (user: object) =>
    JSON.stringify({
      'current-context': 'home',
      contexts: [
        { name: 'work', context: { cluster: 'w', user: 'w' } },
        { name: 'home', context: { cluster: 'h', user: 'h' } },
      ],
      clusters: ['w', 'h'].map((name) => ({
        name,
        cluster: { server: `https://${name}`, 'certificate-authority-data': base64(`${name} ca`) },
      })),
      users: [
        { name: 'w', user: {} },
        { name: 'h', user },
      ],
    });

  it('takes the cluster and user of the current context', () => {
    const user = {
      'client-certificate-data': base64('cert'),
      'client-key-data': base64('key'),
    };

    expect(access(kubeconfig(user))).toEqual({
      server: 'https://h',
      ca: Buffer.from('h ca'),
      cert: Buffer.from('cert'),
      key: Buffer.from('key'),
    });
  });

  it('refuses credentials it cannot use', () => {
    expect(() => access(kubeconfig({ token: 't' }))).toThrow('must hold a client certificate');
  });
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
