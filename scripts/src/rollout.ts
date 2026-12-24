/**
 * Wait until every worker of the endpoint runs the given image; run by `tofu apply` before the
 * app is updated (infra/iac/runpod.tf).
 *
 *   RUNPOD_DEPLOY_API_KEY=... RUNPOD_TRAINING_API_KEY=... \
 *     npm run runpod:rollout -- <endpoint id> <image>
 */
import { loadEnv, required } from './env.ts';
import { runpod } from './runpod.ts';
import { waitForRollout } from './worker-rollout.ts';

const [endpoint, image] = process.argv.slice(2);
if (!endpoint || !image) throw new Error('Usage: rollout.ts <endpoint id> <image>');
loadEnv();
const deploy = runpod(required('RUNPOD_DEPLOY_API_KEY'));
// A worker is a pod, which only the training key may terminate
// (docs/decisions/0024-terminate-old-workers.md).
const training = runpod(required('RUNPOD_TRAINING_API_KEY'));
const client = {
  workers: (id: string) => deploy.workers(id),
  terminate: (id: string) => training.terminate(id),
};
await waitForRollout(client, endpoint, {
  image,
  graceMs: 5 * 60_000,
  limitMs: 30 * 60_000,
  intervalMs: 30_000,
});
