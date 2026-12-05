import type { Instrumentation } from 'next';

export async function register(): Promise<void> {
  if (process.env['NEXT_RUNTIME'] !== 'nodejs') return;
  const { setUpServerReporting } = await import('./lib/server-reporting');
  setUpServerReporting();
}

export const onRequestError: Instrumentation.onRequestError = async (error) => {
  if (process.env['NEXT_RUNTIME'] !== 'nodejs') return;
  const { captureException, flush } = await import('@trombone-synth/observability');
  captureException(error);
  await flush(2000);
};
