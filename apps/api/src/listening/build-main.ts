/**
 * Builds the listening test's pool for the deployed models, then exits: the deploy runs it as a
 * Kubernetes job, and the local stack once it is up. Without changed models it does nothing.
 */
import './instrument.ts';

import path from 'node:path';

import { Logger } from '@nestjs/common';
import { flushObservability, traced } from '@trombone-synth/observability';
import { SoundBankLoader } from 'spessasynth_core';

import { prismaFrom } from '../database/database.ts';
import { KeptRenders } from '../database/kept-renders.ts';
import { MetricsService } from '../metrics/metrics.service.ts';
import { valkeyFrom } from '../renders/backends.ts';
import { endpoint } from '../renders/endpoint.client.ts';
import { RenderJobs } from '../renders/render-jobs.ts';
import { renderStore } from '../renders/render-store.ts';
import { storageFrom } from '../storage/s3.ts';
import { VoicesService } from '../voices/voices.service.ts';
import { buildPool } from './build.ts';
import { poolInputs } from './pool.ts';
import { poolStore } from './pool-store.ts';

const env = process.env;
const logger = new Logger('ListeningPool');
const url = env['RUNPOD_ENDPOINT_URL'];
const valkey = valkeyFrom(env);
const storage = storageFrom(env);
// The record of kept renders, so the app offers the pool's renders as kept; optional, as is the
// record itself.
const prisma = prismaFrom(env);
if (!url || !valkey || !storage) {
  throw new Error('The pool needs RUNPOD_ENDPOINT_URL, VALKEY_URL and STORAGE_URL.');
}

try {
  const voices = new VoicesService(env['MODELS_DIR'] ?? path.resolve('../model/models'));
  const inputs = await poolInputs(env, voices);
  // One trace for the build, each render a trace of its own linked to it; a failure is reported
  // on the build's.
  await traced(
    'build listening pool',
    () =>
      buildPool({
        inputs,
        // A copy, in an ArrayBuffer of its own, as the loader takes.
        bank: SoundBankLoader.fromArrayBuffer(new Uint8Array(inputs.soundBank).buffer),
        voices,
        // The app's own renders, so no client's limit applies; kept renders are shared with the app.
        jobs: new RenderJobs({
          endpoint: endpoint(url, env['RUNPOD_RUNTIME_API_KEY'], fetch),
          events: new MetricsService().renderEvents(),
          valkey,
          store: renderStore(storage),
          ...(prisma ? { record: new KeptRenders(prisma) } : {}),
          renderer: inputs.renderer,
        }),
        store: poolStore(storage),
        log: (message) => {
          logger.log(message);
        },
      }),
    { report: true },
  );
} finally {
  await valkey.quit().catch(() => undefined);
  await prisma?.$disconnect().catch(() => undefined);
  // The build's spans, sent even when it failed, so its error in Sentry has its trace.
  await flushObservability();
}
