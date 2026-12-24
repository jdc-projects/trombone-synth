/**
 * The steps around moving the app to a new worker endpoint; run by `tofu apply`
 * (infra/iac/runpod.tf).
 *
 *   RUNPOD_DEPLOY_API_KEY=... RUNPOD_RUNTIME_API_KEY=... \
 *     npm run runpod:endpoint -- check <endpoint id>
 *     KUBE_CONFIG_PATH=... npm run runpod:endpoint -- \
 *       drain <endpoint id> <prefix of the project's endpoint names> <namespace> <API deployment>
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { modelsLockSchema } from '@trombone-synth/contracts';

import { loadEnv, required } from './env.ts';
import { access, readDeployment } from './kubernetes.ts';
import { repoRoot } from './repo.ts';
import { runpodQueue } from './runpod-queue.ts';
import { runpod } from './runpod.ts';
import { checkEndpoint, drainOthers, waitForRollout } from './worker-endpoint.ts';

const [step, endpoint, prefix, namespace, deployment] = process.argv.slice(2);
loadEnv();
const client = runpod(required('RUNPOD_DEPLOY_API_KEY'));
// The app's own key, so the check also proves that it may use the endpoint.
const queue = runpodQueue(required('RUNPOD_RUNTIME_API_KEY'));

if (step === 'check' && endpoint) {
  const lock = modelsLockSchema.parse(
    JSON.parse(readFileSync(path.join(repoRoot, 'models.lock.json'), 'utf8')),
  );
  // Hosts that have never pulled the image take several minutes, and GPUs can be short.
  await checkEndpoint(queue, client, endpoint, lock, { limitMs: 30 * 60_000, intervalMs: 10_000 });
} else if (step === 'drain' && endpoint && prefix && namespace && deployment) {
  // Read first, so a kubeconfig it cannot use fails at once.
  const cluster = access(readFileSync(required('KUBE_CONFIG_PATH'), 'utf8'));
  await waitForRollout(() => readDeployment(cluster, namespace, deployment), {
    limitMs: 10 * 60_000,
    intervalMs: 10_000,
  });
  // Runpod drops a render 15 minutes after it was asked for (apps/api's endpoint client).
  await drainOthers(queue, client, endpoint, prefix, {
    limitMs: 15 * 60_000,
    intervalMs: 10_000,
    settleMs: 60_000,
  });
} else {
  throw new Error(
    'Usage: endpoint.ts check <endpoint id> | drain <endpoint id> <prefix> <namespace> <deployment>',
  );
}
