import path from 'node:path';

import { suite } from './shared/config.ts';

// The worker renders with an untrained stand-in, so the whole path runs without a trained model.
const models = path.resolve(import.meta.dirname, '../../.generated/fixture-models');

export default suite('e2e', '', '/api/v1/health', {
  setup: `node --conditions=trombone-source ../../scripts/src/models.ts --fixture --out ${models}`,
  env: { MODELS_DIR: models },
  // A render may take up to the minute a test waits for it, longer than Playwright's default 30 s.
  timeout: 90_000,
});
