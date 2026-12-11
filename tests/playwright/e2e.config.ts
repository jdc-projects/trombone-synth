import path from 'node:path';

import { suite } from './shared/config.ts';

// The worker renders with an untrained stand-in, so the whole path runs without a trained model.
const models = path.resolve(import.meta.dirname, '../../.generated/fixture-models');

export default suite('e2e', '', '/api/v1/health', {
  setup: `node --conditions=trombone-source ../../scripts/src/models.ts --fixture --out ${models}`,
  // A worker image of the run's own, so no render kept by an earlier run on this machine is served
  // as kept, and every test that renders sees the offer to.
  env: { MODELS_DIR: models, WORKER_IMAGE: `e2e-${String(Date.now())}` },
  // A render may take up to the minute a test waits for it, longer than Playwright's default 30 s.
  timeout: 90_000,
});
