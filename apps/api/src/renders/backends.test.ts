import { describe, expect, it } from 'vitest';

import type { KeptRenders } from '../database/kept-renders.ts';
import type { VoicesService } from '../voices/voices.service.ts';
import { RenderBackends } from './backends.ts';
import type { RenderStore } from './render-store.ts';

const voices = { deployedVersions: () => ['model-a'] } as unknown as VoicesService;

function backends(prepare: () => Promise<void>, enabled = true) {
  const calls: string[] = [];
  const store = {
    prepare: (deployed: string[]) => {
      calls.push(`prepare ${deployed.join()}`);
      return prepare();
    },
    list: (tag: string) => {
      calls.push(`list ${tag}`);
      return Promise.resolve([]);
    },
  } as unknown as RenderStore;
  const kept = {
    enabled,
    sync: async (deployed: string[], listing: (tag: string) => Promise<unknown>) => {
      calls.push(`sync ${deployed.join()}`);
      for (const tag of deployed) await listing(tag);
    },
  } as unknown as KeptRenders;
  return { ready: () => new RenderBackends(null, store, voices, kept, null).ready(), calls };
}

describe('RenderBackends', () => {
  it('readies storage, then makes the record match it', async () => {
    const { ready, calls } = backends(() => Promise.resolve());
    await ready();

    expect(calls).toEqual(['prepare model-a', 'sync model-a', 'list model-a']);
  });

  it('leaves the record as it was when storage cannot be readied', async () => {
    const { ready, calls } = backends(() => Promise.reject(new Error('down')));
    await ready();

    expect(calls).toEqual(['prepare model-a']);
  });

  it('keeps no record without a database', async () => {
    const { ready, calls } = backends(() => Promise.resolve(), false);
    await ready();

    expect(calls).toEqual(['prepare model-a']);
  });
});
