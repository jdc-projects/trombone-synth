// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { midiFile, note } from '@trombone-synth/performance/writing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Upload } from './upload';

const BEAT = 480;
const midi = (...events: Parameters<typeof midiFile>[0][number]) => midiFile([events]);

/** Show the upload, returning its hidden file input. */
function show(onSelect: (choice: unknown) => void) {
  const { container } = render(<Upload chosen={undefined} onSelect={onSelect} />);
  const input = container.querySelector('input[type="file"]');
  if (!input) throw new Error('No file input');
  return input;
}

function choose(bytes: Uint8Array, name = 'My Tune.mid') {
  const onSelect = vi.fn();
  const input = show(onSelect);
  fireEvent.change(input, { target: { files: [new File([Uint8Array.from(bytes)], name)] } });
  return { onSelect, input };
}

describe('Upload', () => {
  afterEach(cleanup);

  it('offers a readable file as the melody, named after it', async () => {
    const bytes = midi(...note(0, BEAT, 60));
    const { onSelect } = choose(bytes);

    await waitFor(() => {
      expect(onSelect).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'My-Tune', title: 'My Tune.mid', midi: bytes }),
      );
    });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('gives every choice its own key, even of the same file', async () => {
    const bytes = midi(...note(0, BEAT, 60));
    const { onSelect, input } = choose(bytes, '.mid');
    await waitFor(() => {
      expect(onSelect).toHaveBeenCalledTimes(1);
    });
    fireEvent.change(input, { target: { files: [new File([Uint8Array.from(bytes)], '.mid')] } });

    await waitFor(() => {
      expect(onSelect).toHaveBeenCalledTimes(2);
    });
    const [[first], [second]] = onSelect.mock.calls as [
      [{ key: string; name: string }],
      [{ key: string }],
    ];
    expect(first.key).not.toBe(second.key);
    expect(first.name).toBe('upload');
  });

  it.each([
    ['is not MIDI', new TextEncoder().encode('not midi'), /^Not a readable MIDI file/],
    ['has no notes', midi(), 'The file has no melody notes.'],
    ['has only empty notes', midi(...note(0, 0, 60)), 'This file has no melody notes.'],
    ['lasts over 60 s', midi(...note(0, 121 * BEAT, 60)), 'This melody lasts longer than 60 s.'],
    ['is over 256 KiB', new Uint8Array(256 * 1024 + 1), 'This file is larger than 256 KiB.'],
  ])('explains a file that %s, and offers nothing', async (_, bytes, message) => {
    const { onSelect } = choose(bytes);

    expect((await screen.findByRole('alert')).textContent).toMatch(message);
    expect(
      screen.getByRole('button', { name: 'Choose a MIDI file' }).getAttribute('aria-describedby'),
    ).toBe('upload-problem');
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('clears the input, so the browser reports the same file chosen again', async () => {
    const { onSelect, input } = choose(midi(...note(0, BEAT, 60)));

    await waitFor(() => {
      expect(onSelect).toHaveBeenCalledTimes(1);
    });
    expect((input as HTMLInputElement).value).toBe('');
  });

  it('keeps only the latest of two choices read at once', async () => {
    const onSelect = vi.fn();
    const input = show(onSelect);
    const file = (name: string) => new File([Uint8Array.from(midi(...note(0, BEAT, 60)))], name);
    fireEvent.change(input, { target: { files: [file('first.mid')] } });
    fireEvent.change(input, { target: { files: [file('second.mid')] } });

    await waitFor(() => {
      expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ title: 'second.mid' }));
    });
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('does nothing when the choice is cancelled', () => {
    const onSelect = vi.fn();
    fireEvent.change(show(onSelect), { target: { files: [] } });

    expect(onSelect).not.toHaveBeenCalled();
  });
});
