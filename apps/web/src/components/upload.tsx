'use client';

import { MAX_MELODY_SECONDS, MAX_UPLOAD_BYTES } from '@trombone-synth/contracts';
import { MidiError, parseMelody } from '@trombone-synth/performance';
import { useRef, useState, type ChangeEvent } from 'react';

import type { Choice } from '../lib/choice';

/** Why a MIDI file cannot be used, or nothing when it can. */
function problemWith(midi: Uint8Array): string | undefined {
  try {
    const { notes, duration } = parseMelody(midi);
    if (notes.length === 0) return 'This file has no melody notes.';
    if (duration > MAX_MELODY_SECONDS) return 'This melody lasts longer than 60 s.';
  } catch (error) {
    if (!(error instanceof MidiError)) throw error;
    return error.message;
  }
  return undefined;
}

/** Choose a MIDI file to play instead of a library melody. Nothing is uploaded until it plays. */
export function Upload({ onSelect }: Readonly<{ onSelect: (choice: Choice) => void }>) {
  const [problem, setProblem] = useState<string>();
  // Each choice supersedes any earlier one still being read.
  const latest = useRef(0);

  const choose = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    // Cleared, so choosing the same file again (after a library melody, say) still counts.
    input.value = '';
    if (!file) return;
    latest.current += 1;
    const thisChoice = latest.current;
    if (file.size > MAX_UPLOAD_BYTES) {
      setProblem('This file is larger than 256 KiB.');
      return;
    }
    const midi = new Uint8Array(await file.arrayBuffer());
    if (thisChoice !== latest.current) return;
    const found = problemWith(midi);
    setProblem(found);
    if (found) return;
    const name = file.name.replace(/\.midi?$/i, '').replace(/[^\w-]+/g, '-') || 'upload';
    onSelect({ key: `upload:${crypto.randomUUID()}`, name, title: file.name, midi });
  };

  return (
    <div>
      <label>
        Or use your own MIDI file (at most 256 KiB and 60 s, one note at a time){' '}
        <input
          type="file"
          accept=".mid,.midi,audio/midi"
          aria-describedby={problem ? 'upload-problem' : undefined}
          onChange={(event) => void choose(event)}
        />
      </label>
      {problem && (
        <p id="upload-problem" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}
