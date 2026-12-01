import { describe, expect, it } from 'vitest';

import { store, unreachableStore } from './support/backends.ts';

const audio = Buffer.from('fLaC audio');

describe('RenderStore', () => {
  it('keeps a render under its release', async () => {
    const renders = store();
    expect(await renders.has('model-a', 'hash')).toBe(false);
    expect(await renders.put('model-a', 'hash', audio)).toBe(true);

    expect(await renders.has('model-a', 'hash')).toBe(true);
    expect((await renders.get('model-a', 'hash'))?.toString()).toBe('fLaC audio');
    expect(await renders.has('model-b', 'hash')).toBe(false);
    expect(await renders.get('model-b', 'hash')).toBeUndefined();
  });

  it('deletes the renders of releases no longer deployed, and keeps the deployed ones', async () => {
    const renders = store();
    await renders.prepare([]);
    for (const tag of ['model-old', 'model-kept', 'model-other']) {
      for (const hash of ['one', 'two']) await renders.put(tag, hash, audio);
    }
    await renders.prepare(['model-kept']);

    expect(await renders.has('model-old', 'one')).toBe(false);
    expect(await renders.has('model-old', 'two')).toBe(false);
    expect(await renders.has('model-other', 'one')).toBe(false);
    expect(await renders.has('model-kept', 'one')).toBe(true);
    expect(await renders.has('model-kept', 'two')).toBe(true);
  });

  it('answers as if nothing is kept while storage is down', async () => {
    const renders = unreachableStore();

    expect(await renders.has('model-a', 'hash')).toBe(false);
    expect(await renders.get('model-a', 'hash')).toBeUndefined();
    expect(await renders.put('model-a', 'hash', audio)).toBe(false);
    await expect(renders.prepare(['model-a'])).rejects.toThrow();
  });
});
