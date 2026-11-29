// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react';
import type { Melody } from '@trombone-synth/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MelodyPicker } from './melody-picker';
import { renderWithQueries } from './test-query';

const melody = (id: string, group: Melody['group']): Melody => ({
  id,
  title: id,
  group,
  source: 'Test',
  licence: 'Test',
  durationSeconds: 12.4,
});
const melodies = [melody('scale', 'generated'), melody('tune', 'test')];

describe('MelodyPicker', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('groups the library, leaving out empty groups, and reports the choice', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(Response.json({ melodies })));
    const onSelect = vi.fn();

    renderWithQueries(<MelodyPicker selected={melodies[1]} onSelect={onSelect} />);

    expect(await screen.findByRole('group', { name: 'Exercises' })).toBeDefined();
    expect(screen.queryByRole('group', { name: 'Tunes' })).toBeNull();
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'tune (12 s)' }).checked).toBe(true);

    fireEvent.click(screen.getByRole('radio', { name: 'scale (12 s)' }));
    expect(onSelect).toHaveBeenCalledWith(melodies[0]);
  });

  it('shows progress, then says so when the API fails', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response(null, { status: 500 })));

    renderWithQueries(<MelodyPicker selected={undefined} onSelect={vi.fn()} />);

    expect(screen.getByRole('status').textContent).toBe('Loading melodies…');
    expect((await screen.findByRole('alert')).textContent).toBe('Could not load the melodies.');
  });
});
