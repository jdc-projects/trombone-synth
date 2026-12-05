import { startObservability } from '@trombone-synth/observability';

import { installJsonConsole } from './json-log';

export function setUpServerReporting(): void {
  if (process.env.NODE_ENV === 'production') installJsonConsole();
  startObservability('web');
}
