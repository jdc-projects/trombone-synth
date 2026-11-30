/** Terminate project pods past their deadline; run every 15 minutes by the reaper workflow. */
import { loadEnv, required } from './env.ts';
import { runpod } from './runpod.ts';
import { reap } from './training/reap.ts';

loadEnv();
await reap(runpod(required('RUNPOD_TRAINING_API_KEY')), Date.now(), (line) => {
  console.log(line);
});
