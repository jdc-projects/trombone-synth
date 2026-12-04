'use client';

import { ROUND_PAIRS, type Pair, type VoteResult } from '@trombone-synth/contracts';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import { castVote, ListeningRefused, madeByName, requestPair } from '../lib/blind-test';
import { Button, Card, Spinner } from './ui';

type Side = 'a' | 'b';

type Stage =
  | { kind: 'start' }
  | { kind: 'loading' }
  | { kind: 'judging'; pair: Pair; heard: Set<Side>; voting: boolean; long: boolean }
  | { kind: 'revealed'; pair: Pair; pick: Side; result: VoteResult }
  | { kind: 'failed'; message: string; retry: 'pair' | 'vote'; pair?: Pair };

const SIDES: Side[] = ['a', 'b'];
const LABEL: Record<Side, string> = { a: 'A', b: 'B' };

/** The API takes a vote no sooner than the clips last, less this much. */
const EARLY_MS = 500;

const explain = (error: unknown) =>
  error instanceof ListeningRefused
    ? error.message
    : 'Something went wrong reaching the test. Try again in a moment.';

/** One clip of the pair, played with the browser's own controls. */
function Clip({
  side,
  src,
  onPlay,
  onError,
  register,
}: Readonly<{
  side: Side;
  src: string;
  onPlay: () => void;
  onError: () => void;
  register: (element: HTMLAudioElement | null) => void;
}>) {
  return (
    <Card className="flex flex-col gap-3 p-4">
      <h3 className="text-lg font-semibold">Clip {LABEL[side]}</h3>
      <audio
        ref={register}
        controls
        preload="auto"
        src={src}
        onPlay={onPlay}
        onError={onError}
        aria-label={`Clip ${LABEL[side]}`}
        className="w-full"
      />
    </Card>
  );
}

/**
 * The blind test: a round of pairs, each two clips of one passage from different sources. The
 * listener hears both, picks the one more like a real trombone, and is told what each was.
 */
export function BlindTest() {
  const [stage, setStage] = useState<Stage>({ kind: 'start' });
  // Read only when asking for the next pair, so it is kept without re-rendering.
  const round = useRef<string | undefined>(undefined);
  const [done, setDone] = useState(0);
  const players = useRef<Partial<Record<Side, HTMLAudioElement | null>>>({});

  const nextPair = async (continuing: string | undefined) => {
    setStage({ kind: 'loading' });
    try {
      const pair = await requestPair(continuing);
      round.current = pair.round;
      setStage({ kind: 'judging', pair, heard: new Set(), voting: false, long: false });
    } catch (error) {
      setStage({ kind: 'failed', message: explain(error), retry: 'pair' });
    }
  };

  const newRound = () => {
    setDone(0);
    round.current = undefined;
    void nextPair(undefined);
  };

  // Choosing opens once the clips could have been heard through, as the API counts no sooner.
  const judging = stage.kind === 'judging' ? stage.pair : undefined;
  useEffect(() => {
    if (!judging) return undefined;
    const timer = setTimeout(
      () => {
        setStage((current) =>
          current.kind === 'judging' && current.pair.id === judging.id
            ? { ...current, long: true }
            : current,
        );
      },
      Math.max(0, judging.seconds * 1000 - EARLY_MS),
    );
    return () => {
      clearTimeout(timer);
    };
  }, [judging]);

  const vote = async (pair: Pair, pick: Side) => {
    for (const player of Object.values(players.current)) player?.pause();
    setStage({ kind: 'judging', pair, heard: new Set(SIDES), voting: true, long: true });
    try {
      const result = await castVote(pair.id, pick);
      setDone((count) => count + 1);
      setStage({ kind: 'revealed', pair, pick, result });
    } catch (error) {
      // Too soon, too many, or the database was down: the pair can still be answered. Otherwise,
      // answered already or expired, it is gone.
      const again = error instanceof ListeningRefused && [422, 429, 503].includes(error.status);
      setStage({ kind: 'failed', message: explain(error), retry: again ? 'vote' : 'pair', pair });
    }
  };

  const played = (pair: Pair, side: Side) => {
    // One clip at a time, so the two are heard apart.
    for (const other of SIDES) if (other !== side) players.current[other]?.pause();
    setStage((current) =>
      current.kind === 'judging' && current.pair.id === pair.id
        ? { ...current, heard: new Set([...current.heard, side]) }
        : current,
    );
  };

  const unplayable = (pair: Pair) => {
    setStage((current) =>
      current.kind === 'judging' && current.pair.id === pair.id
        ? {
            kind: 'failed',
            message: 'A clip could not be loaded. Try another pair.',
            retry: 'pair',
          }
        : current,
    );
  };

  const roundOver = done >= ROUND_PAIRS;

  return (
    <div className="flex flex-col gap-6">
      <p role="status" className="text-sm text-ink-muted">
        {stage.kind === 'start'
          ? `A round is ${String(ROUND_PAIRS)} pairs.`
          : `Pair ${String(Math.min(done + (stage.kind === 'revealed' ? 0 : 1), ROUND_PAIRS))} of ${String(ROUND_PAIRS)}`}
      </p>

      {stage.kind === 'start' && (
        <div>
          <Button variant="primary" onPress={newRound}>
            Start a round
          </Button>
        </div>
      )}

      {stage.kind === 'loading' && (
        <p className="flex items-center gap-2 text-ink-muted">
          <Spinner /> Choosing a pair…
        </p>
      )}

      {stage.kind === 'judging' && (
        <section aria-labelledby="question" className="flex flex-col gap-4">
          <h2 id="question" className="text-lg font-semibold">
            Which sounds more like a real trombone?
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {SIDES.map((side) => (
              <Clip
                key={`${stage.pair.id}-${side}`}
                side={side}
                src={stage.pair[side]}
                onPlay={() => {
                  played(stage.pair, side);
                }}
                onError={() => {
                  unplayable(stage.pair);
                }}
                register={(element) => {
                  players.current[side] = element;
                }}
              />
            ))}
          </div>
          {(stage.heard.size < 2 || !stage.long) && (
            <p className="text-sm text-ink-muted">Listen to both clips to choose.</p>
          )}
          <div className="flex flex-wrap gap-3">
            {SIDES.map((side) => (
              <Button
                key={side}
                variant="primary"
                isDisabled={stage.heard.size < 2 || !stage.long || stage.voting}
                onPress={() => void vote(stage.pair, side)}
              >
                {LABEL[side]} sounds more real
              </Button>
            ))}
          </div>
        </section>
      )}

      {stage.kind === 'revealed' && (
        <section aria-label="What they were" className="flex flex-col gap-4">
          <Card className="p-4">
            <h2 className="text-lg font-semibold">You picked {LABEL[stage.pick]}</h2>
            <ul className="mt-2 flex flex-col gap-1">
              {SIDES.map((side) => (
                <li key={side}>
                  {LABEL[side]} was {madeByName(stage.result[side])}.
                </li>
              ))}
            </ul>
          </Card>
          {roundOver ? (
            <div className="flex flex-col gap-3">
              <p>That is the end of the round. Thank you.</p>
              <div className="flex flex-wrap items-center gap-3">
                <Button variant="primary" onPress={newRound}>
                  Play another round
                </Button>
                <Link
                  href="/blind-test/results"
                  className="font-medium text-accent underline underline-offset-2"
                >
                  See the results
                </Link>
              </div>
            </div>
          ) : (
            <div>
              <Button variant="primary" onPress={() => void nextPair(round.current)}>
                Next pair
              </Button>
            </div>
          )}
        </section>
      )}

      {stage.kind === 'failed' && (
        <div role="alert" className="flex flex-col items-start gap-3">
          <p>{stage.message}</p>
          <Button
            onPress={() => {
              const { pair } = stage;
              if (stage.retry === 'vote' && pair) {
                setStage({
                  kind: 'judging',
                  pair,
                  heard: new Set(SIDES),
                  voting: false,
                  long: true,
                });
              } else {
                void nextPair(round.current);
              }
            }}
          >
            Try again
          </Button>
        </div>
      )}
    </div>
  );
}
