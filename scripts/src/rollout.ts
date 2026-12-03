/**
 * Wait until every worker of the endpoint runs the given image; run by `tofu apply` before the
 * app is updated (infra/iac/runpod.tf).
 *
 *   RUNPOD_DEPLOY_API_KEY=... npm run runpod:rollout -- <endpoint id> <image>
 */
import { loadEnv, required } from './env.ts';
import { runpod } from './runpod.ts';
import { waitForRollout } from './worker-rollout.ts';

const [endpoint, image] = process.argv.slice(2);
if (!endpoint || !image) throw new Error('Usage: rollout.ts <endpoint id> <image>');
loadEnv();
// The rollout after a deploy took 17 minutes on 2026-12-03.
await waitForRollout(runpod(required('RUNPOD_DEPLOY_API_KEY')), endpoint, {
  image,
  limitMs: 30 * 60_000,
  intervalMs: 30_000,
});
