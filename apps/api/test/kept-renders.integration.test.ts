import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  keptRendersSchema,
  renderJobSchema,
  renderLookupSchema,
  renderSchema,
  type RenderRequest,
} from '@trombone-synth/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { PrismaClient } from '../src/.generated/prisma/client.ts';
import { PRISMA } from '../src/database/database.ts';
import { KEPT_DAYS, KeptRenders } from '../src/database/kept-renders.ts';
import { DatabaseUnavailableError } from '../src/database/vote-totals.ts';
import type { Endpoint } from '../src/renders/endpoint.client.ts';
import { RenderJobs } from '../src/renders/render-jobs.ts';
import type { RenderStore } from '../src/renders/render-store.ts';
import { RENDER_JOBS } from '../src/renders/renders.service.ts';
import { MODELS_DIR } from '../src/voices/voices.service.ts';
import { createTestApp } from './create-test-app.ts';
import {
  database,
  store,
  unreachableDatabase,
  unreachableStore,
  valkey,
} from './support/backends.ts';

const DAY_MS = 86_400_000;
const flac = Buffer.from('fLaC audio').toString('base64');

/** A model tag no other test uses, so the rows under it are this test's own. */
const freshTag = () => `model-professional-${randomUUID()}`;

/** The professional model deployed under `tag`. */
function models(tag: string): string {
  const folder = mkdtempSync(path.join(tmpdir(), 'models-'));
  mkdirSync(path.join(folder, 'professional'));
  writeFileSync(
    path.join(folder, 'professional/run.json'),
    JSON.stringify({ releaseTag: tag, model: 'professional' }),
  );
  return folder;
}

interface Setup {
  prisma?: PrismaClient;
  kept?: RenderStore;
  /** The deployed model's tag; one no other test uses unless given. */
  tag?: string;
}

/** The API with a faked endpoint that completes every render it is given, and a fresh model tag. */
async function api({ prisma = database(), kept = store(), tag = freshTag() }: Setup = {}) {
  const runs: unknown[] = [];
  const unrecorded: unknown[] = [];
  const endpoint: Endpoint = {
    url: 'https://runpod.test/e',
    at: () => endpoint,
    run: (input) => {
      runs.push(input);
      return Promise.resolve(`job-${String(runs.length)}`);
    },
    status: () =>
      Promise.resolve({
        status: 'COMPLETED',
        output: { audioFlacBase64: flac, modelVersion: tag },
      }),
    health: () => Promise.resolve({ workers: { idle: 1 } }),
    cancel: () => Promise.resolve(),
  };
  const events = {
    started() {},
    cached() {},
    coldStart() {},
    finished() {},
    refused() {},
    unrecorded: () => unrecorded.push(true),
  };
  const record = new KeptRenders(prisma);
  const jobs = new RenderJobs({
    endpoint,
    events,
    ...(await valkey()),
    store: kept,
    record,
  });
  const app = await createTestApp([
    [RENDER_JOBS, jobs],
    [MODELS_DIR, models(tag)],
    [PRISMA, prisma],
  ]);
  return { app, runs, unrecorded, tag };
}

let app: NestFastifyApplication | undefined;
afterEach(async () => {
  await app?.close();
  app = undefined;
});

const ODE: RenderRequest = { voice: 'professional', melody: 'ode-to-joy' };

/**
 * Renders the request to the end, asking for its status until it is finished, as the page does:
 * keeping it can outlast one status request's wait on a busy machine.
 */
async function renderToEnd(target: NestFastifyApplication, request: RenderRequest = ODE) {
  const { job } = renderSchema.parse(
    (await target.inject({ method: 'POST', url: '/api/v1/renders', payload: request })).json(),
  );
  await vi.waitFor(
    async () => {
      const status = renderJobSchema.parse(
        (await target.inject({ url: `/api/v1/renders/${job?.id ?? ''}` })).json(),
      ).status;
      expect(['completed', 'failed']).toContain(status);
    },
    { timeout: 10_000, interval: 100 },
  );
}

const lookup = async (target: NestFastifyApplication, request: RenderRequest = ODE) => {
  const response = await target.inject({
    method: 'POST',
    url: '/api/v1/renders/lookup',
    payload: request,
  });
  expect(response.statusCode).toBe(200);
  return renderLookupSchema.parse(response.json()).render;
};

const keptMelodies = async (target: NestFastifyApplication) => {
  const response = await target.inject({ url: '/api/v1/renders/kept?voice=professional' });
  return { status: response.statusCode, body: response.json<unknown>() };
};

// Keeping a render takes several requests to RustFS and Postgres, which a busy runner can take
// seconds over: renderToEnd waits up to 10 s for them.
describe('the record of kept renders', { timeout: 20_000 }, () => {
  it('records a render once it is kept, then lists and looks it up without a new job', async () => {
    const setup = await api();
    app = setup.app;

    expect(await lookup(app)).toBeNull();
    expect(keptRendersSchema.parse((await keptMelodies(app)).body).melodies).toEqual([]);

    await renderToEnd(app);
    const found = await lookup(app);
    expect(found?.job).toMatchObject({ status: 'completed', modelVersion: setup.tag });
    expect(found?.curves.f0Hz.length).toBeGreaterThan(0);
    const audio = await app.inject({ url: `/api/v1/renders/${found?.job?.id ?? ''}/audio` });
    expect(audio.rawPayload.toString()).toBe('fLaC audio');
    expect(keptRendersSchema.parse((await keptMelodies(app)).body).melodies).toEqual([
      'ode-to-joy',
    ]);
    expect(setup.runs).toHaveLength(1);
  });

  it('looks up an upload as well as a library melody', async () => {
    const setup = await api();
    app = setup.app;
    const midi = (await app.inject({ url: '/api/v1/melodies/legato-phrase/midi' })).rawPayload;
    const upload = { voice: 'professional' as const, midiBase64: midi.toString('base64') };

    expect(await lookup(app, upload)).toBeNull();
    await renderToEnd(app, upload);

    expect((await lookup(app, upload))?.job?.status).toBe('completed');
    // The same notes from the library are the same render.
    expect(
      (await lookup(app, { voice: 'professional', melody: 'legato-phrase' }))?.job,
    ).toBeTruthy();
  });

  it('never starts a render, even with nothing kept', async () => {
    const setup = await api();
    app = setup.app;
    for (const melody of ['ode-to-joy', 'legato-phrase', 'slide-showcase']) {
      expect(await lookup(app, { voice: 'professional', melody })).toBeNull();
    }

    expect(setup.runs).toHaveLength(0);
  });

  it('does not offer a recorded render that storage no longer keeps', async () => {
    const setup = await api();
    app = setup.app;
    await renderToEnd(app);
    await app.close();
    // Storage loses it, as its expiry or a full volume would, without the record knowing.
    const restarted = await api({ kept: store(), tag: setup.tag });
    app = restarted.app;

    expect(keptRendersSchema.parse((await keptMelodies(app)).body).melodies).toEqual([
      'ode-to-joy',
    ]);
    expect(await lookup(app)).toBeNull();
    expect(restarted.runs).toHaveLength(0);
  });

  it('records nothing for a render held in Valkey while storage is down', async () => {
    const prisma = database();
    const setup = await api({ prisma, kept: unreachableStore() });
    app = setup.app;
    await renderToEnd(app);

    expect(await prisma.keptRender.count({ where: { modelTag: setup.tag } })).toBe(0);
  });

  it('asks storage alone while the record is unreachable, and renders all the same', async () => {
    const setup = await api({ prisma: unreachableDatabase() });
    app = setup.app;

    await renderToEnd(app);
    expect(setup.unrecorded).toHaveLength(1);
    expect((await lookup(app))?.job?.status).toBe('completed');
    expect((await keptMelodies(app)).status).toBe(503);
  });
});

describe('KeptRenders', () => {
  it('ignores a render recorded longer ago than storage keeps it', async () => {
    const prisma = database();
    const tag = freshTag();
    let now = Date.now();
    const record = new KeptRenders(prisma, () => now);
    await record.record(tag, 'old');
    now += KEPT_DAYS * DAY_MS - 1000;
    await record.record(tag, 'new');
    now += 2000;

    expect([...(await record.kept(tag, ['old', 'new', 'never']))]).toEqual(['new']);
  });

  it('matches storage: adds what it keeps, forgets what it does not and every tag not deployed', async () => {
    const prisma = database();
    const record = new KeptRenders(prisma);
    const [deployed, retired] = [freshTag(), freshTag()];
    await record.record(deployed, 'gone');
    await record.record(retired, 'kept');
    const written = new Date(Date.now() - DAY_MS);

    await record.sync([deployed], (tag) =>
      Promise.resolve(tag === deployed ? [{ hash: 'listed', storedAt: written }] : []),
    );

    expect([...(await record.kept(deployed, ['gone', 'listed']))]).toEqual(['listed']);
    expect(await record.kept(retired, ['kept'])).toEqual(new Set());
    const [row] = await prisma.keptRender.findMany({ where: { modelTag: deployed } });
    expect(row?.storedAt).toEqual(written);
  });

  it('keeps a render recorded while storage was being listed', async () => {
    const record = new KeptRenders(database());
    const tag = freshTag();

    await record.sync([tag], async () => {
      await record.record(tag, 'during');
      return [];
    });

    expect([...(await record.kept(tag, ['during']))]).toEqual(['during']);
  });

  it('lists what storage keeps under a model tag', async () => {
    const kept = store();
    const tag = freshTag();
    await kept.prepare([]);
    await kept.put(tag, 'one', Buffer.from('a'));
    await kept.put(tag, 'two', Buffer.from('b'));
    await kept.put(freshTag(), 'other', Buffer.from('c'));

    const listed = await kept.list(tag);
    expect(listed.map(({ hash }) => hash).sort()).toEqual(['one', 'two']);
    expect(listed.every(({ storedAt }) => Date.now() - storedAt.getTime() < 60_000)).toBe(true);
  });

  it('says the database is unavailable when it cannot be reached', async () => {
    const record = new KeptRenders(unreachableDatabase());

    await expect(record.record(freshTag(), 'hash')).rejects.toBeInstanceOf(
      DatabaseUnavailableError,
    );
    await expect(record.kept(freshTag(), ['hash'])).rejects.toBeInstanceOf(
      DatabaseUnavailableError,
    );
  });
});
