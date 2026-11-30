/**
 * Terminate project pods past their deadline, then check the balance; run every 15 minutes by the
 * reaper workflow. A balance below the warning threshold fails the run, which GitHub reports.
 */
import { appendFileSync } from 'node:fs';

import { loadEnv, required } from './env.ts';
import { runpod } from './runpod.ts';
import { balanceWarning, reap } from './training/reap.ts';

loadEnv();
const client = runpod(required('RUNPOD_TRAINING_API_KEY'));
const log = (line: string) => {
  console.log(line);
  if (process.env['GITHUB_STEP_SUMMARY'])
    appendFileSync(process.env['GITHUB_STEP_SUMMARY'], `${line}\n`);
};
await reap(client, Date.now(), log);
const balance = await client.balance();
log(`Runpod balance: $${balance.toFixed(2)}`);
const warning = balanceWarning(balance);
if (warning) {
  console.error(warning);
  process.exitCode = 1;
}
