/** Whether a deployment is rolled out, read from the cluster with the deploy's own kubeconfig. */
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
  'current-context': string;
  contexts: { name: string; context: { cluster: string; user: string } }[];
  clusters: { name: string; cluster: { server: string; 'certificate-authority-data'?: string } }[];
  users: {
    name: string;
    user: { 'client-certificate-data'?: string; 'client-key-data'?: string };
  }[];
}

interface Access {
  server: string;
  ca: Buffer;
  cert: Buffer;
  key: Buffer;
}

/** The cluster and client certificate of a kubeconfig's current context, as the providers use it. */
export function access(kubeconfig: string): Access {
  const config = parse(kubeconfig) as Kubeconfig;
  const named = <T extends { name: string }>(items: T[], name?: string) =>
    items.find((item) => item.name === name);
  const context = named(config.contexts, config['current-context'])?.context;
  const cluster = named(config.clusters, context?.cluster)?.cluster;
  const user = named(config.users, context?.user)?.user;
  const [ca, cert, key] = [
    cluster?.['certificate-authority-data'],
    user?.['client-certificate-data'],
    user?.['client-key-data'],
  ].map((data) => data && Buffer.from(data, 'base64'));
  if (!cluster || !ca || !cert || !key) {
    throw new Error("The kubeconfig's current context must hold a client certificate inline");
  }
  return { server: cluster.server, ca, cert, key };
}

/** Reads a deployment from the cluster. */
export function readDeployment(
  { server, ...credentials }: Access,
  namespace: string,
  name: string,
): Promise<Deployment> {
  const url = new URL(`/apis/apps/v1/namespaces/${namespace}/deployments/${name}`, server);
  return new Promise((resolve, reject) => {
    // Not fetch, which takes no client certificate.
    request(url, {
      ...credentials,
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
