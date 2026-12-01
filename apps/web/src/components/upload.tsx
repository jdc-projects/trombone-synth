'use client';

import { MAX_MELODY_SECONDS, MAX_UPLOAD_BYTES } from '@trombone-synth/contracts';
import { MidiError, parseMelody } from '@trombone-synth/performance';
import { FileUp } from 'lucide-react';
import { useRef, useState } from 'react';
import { DropZone, FileTrigger, Text } from 'react-aria-components';

import type { Choice } from '../lib/choice';
import { Button } from './ui';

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
export function Upload({
  chosen,
  onSelect,
}: Readonly<{ chosen: Choice | undefined; onSelect: (choice: Choice) => void }>) {
  const [problem, setProblem] = useState<string>();
  // Each choice supersedes any earlier one still being read.
  const latest = useRef(0);

  const choose = async (file: File) => {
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
      <DropZone
        aria-label="Your own MIDI file"
        onDrop={async (event) => {
          const item = event.items.find((each) => each.kind === 'file');
          if (item?.kind === 'file') await choose(await item.getFile());
        }}
        className={`flex flex-col items-center gap-2 rounded-xl border-2 border-dashed px-4 py-5 text-center transition-colors outline-none data-[drop-target]:border-accent data-[drop-target]:bg-accent-soft data-[focus-visible]:outline-2 data-[focus-visible]:outline-accent ${chosen ? 'border-accent bg-accent-soft' : 'border-line'}`}
      >
        <FileUp aria-hidden="true" className="size-6 text-ink-muted" />
        <Text slot="label" className="font-medium">
          {chosen ? `Your file: ${chosen.title}` : 'Or use your own MIDI file'}
        </Text>
        <p className="text-sm text-ink-muted">
          Drop it here, or choose it. One note at a time, at most 60 s and 256 KiB.
        </p>
        <FileTrigger
          acceptedFileTypes={['.mid', '.midi', 'audio/midi']}
          onSelect={(files) => {
            const file = files?.[0];
            if (file) void choose(file);
          }}
        >
          <Button aria-describedby={problem ? 'upload-problem' : undefined}>
            {chosen ? 'Choose another file' : 'Choose a MIDI file'}
          </Button>
        </FileTrigger>
      </DropZone>
      {problem && (
        <p
          id="upload-problem"
          role="alert"
          className="mt-2 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger"
        >
          {problem}
        </p>
      )}
    </div>
  );
}
