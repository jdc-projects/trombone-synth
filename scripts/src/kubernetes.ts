/** Whether a deployment is rolled out, read from the cluster with the deploy's own kubeconfig. */
import { readFileSync } from 'node:fs';
import { request } from 'node:https';

import { parse } from 'yaml';

/** The parts of a Kubernetes Deployment that say how far its rollout is. */
export interface Deployment {
  metadata: { generation: number };
  spec: { replicas: number };
  status: {
    observedGeneration?: number;
    replicas?: number;
    updatedReplicas?: number;
    availableReplicas?: number;
  };
}

/** Whether every replica is of the latest version, available, and the only ones, as kubectl has it. */
export function isRolledOut({ metadata, spec, status }: Deployment): boolean {
  return (
    (status.observedGeneration ?? 0) >= metadata.generation &&
    [status.replicas, status.updatedReplicas, status.availableReplicas].every(
      (count) => (count ?? 0) === spec.replicas,
    )
  );
}

interface Kubeconfig {
  clusters: { cluster: { server: string; 'certificate-authority-data': string } }[];
  users: { user: { 'client-certificate-data': string; 'client-key-data': string } }[];
}

const decoded = (data: string) => Buffer.from(data, 'base64');

/** Reads a deployment from the cluster of `kubeconfig`, which holds one cluster and one user. */
export function readDeployment(
  kubeconfig: string,
  namespace: string,
  name: string,
): Promise<Deployment> {
  const { clusters, users } = parse(readFileSync(kubeconfig, 'utf8')) as Kubeconfig;
  const [cluster, user] = [clusters[0]?.cluster, users[0]?.user];
  if (!cluster || !user) throw new Error(`${kubeconfig} names no cluster or no user`);
  const url = new URL(`/apis/apps/v1/namespaces/${namespace}/deployments/${name}`, cluster.server);
  return new Promise((resolve, reject) => {
    // Not fetch, which takes no client certificate.
    request(url, {
      ca: decoded(cluster['certificate-authority-data']),
      cert: decoded(user['client-certificate-data']),
      key: decoded(user['client-key-data']),
      signal: AbortSignal.timeout(30_000),
    })
      .on('response', (response) => {
        const chunks: Buffer[] = [];
        response
          .on('data', (chunk: Buffer) => chunks.push(chunk))
          .on('error', reject)
          .on('end', () => {
            if (response.statusCode === 200) {
              resolve(JSON.parse(Buffer.concat(chunks).toString()) as Deployment);
            } else {
              reject(new Error(`Kubernetes answered ${String(response.statusCode)} for ${name}`));
            }
          });
      })
      .on('error', reject)
      .end();
  });
}
