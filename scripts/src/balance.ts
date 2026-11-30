/** Print the Runpod balance against the budget thresholds (docs/specs/operations/budget.md). */
import { loadEnv, required } from './env.ts';
import { runpod } from './runpod.ts';
import { BALANCE_FLOOR } from './training/launch.ts';

loadEnv();
const balance = await runpod(required('RUNPOD_TRAINING_API_KEY')).balance();
console.log(`Runpod balance: $${balance.toFixed(2)}`);
if (balance < BALANCE_FLOOR) {
  console.log(`Below $${BALANCE_FLOOR.toString()}: training refuses to start`);
}
