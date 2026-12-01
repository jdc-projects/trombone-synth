import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Transport } from './transport';

/** A stand-in audio device whose clock the test moves by hand. */
class FakeContext {
  currentTime = 0;
  destination = {};
  resume = () => Promise.resolve();
  close = () => Promise.resolve();
}

interface FakeNode {
  buffer: { duration: number };
  started?: number;
  stopped: boolean;
  onended: (() => void) | null;
}

let nodes: FakeNode[] = [];
let context: FakeContext;

const buffer = (duration: number) => ({ duration }) as AudioBuffer;
const playing = () => nodes.filter(({ stopped }) => !stopped);

describe('Transport', () => {
  beforeEach(() => {
    nodes = [];
    context = new FakeContext();
    vi.stubGlobal(
      'AudioContext',
      vi.fn(function () {
        return context;
      }),
    );
    vi.stubGlobal(
      'AudioBufferSourceNode',
      vi.fn(function (_: unknown, { buffer: played }: { buffer: { duration: number } }) {
        const node: FakeNode & Record<string, unknown> = {
          buffer: played,
          stopped: false,
          onended: null,
          connect: () => undefined,
          start: (_when: number, offset: number) => {
            node.started = offset;
          },
          stop: () => {
            node.stopped = true;
          },
        };
        nodes.push(node);
        return node;
      }),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('plays the loaded sound from the start, then pauses where it got to', async () => {
    const transport = new Transport();
    transport.load(buffer(10));
    await transport.play();

    expect(playing()).toHaveLength(1);
    expect(nodes[0]?.started).toBe(0);
    context.currentTime = 3;
    transport.pause();

    expect(transport.getState().playing).toBe(false);
    expect(transport.position()).toBe(3);
    expect(playing()).toHaveLength(0);
  });

  it('carries on from the same moment when another sound is loaded while playing', async () => {
    const transport = new Transport();
    const sine = buffer(10);
    transport.load(sine);
    await transport.play();
    context.currentTime = 4;

    const sampled = buffer(11);
    transport.load(sampled);

    expect(playing()).toHaveLength(1);
    expect(playing()[0]?.buffer).toBe(sampled);
    expect(playing()[0]?.started).toBe(4);
    expect(transport.getState()).toMatchObject({ playing: true, duration: 11 });
  });

  it('pauses on a source with nothing to play, and resumes there when it has', async () => {
    const transport = new Transport();
    transport.load(buffer(10));
    await transport.play();
    context.currentTime = 2;

    transport.load(null);
    expect(transport.getState()).toMatchObject({ playing: false, loaded: false });
    expect(transport.position()).toBe(2);

    transport.load(buffer(10));
    await transport.play();
    expect(playing()[0]?.started).toBe(2);
  });

  it('seeks while paused and while playing', async () => {
    const transport = new Transport();
    transport.load(buffer(10));
    transport.seek(6);
    expect(transport.position()).toBe(6);

    await transport.play();
    expect(playing()[0]?.started).toBe(6);
    transport.seek(1);
    expect(playing()).toHaveLength(1);
    expect(playing()[0]?.started).toBe(1);
    transport.seek(99);
    expect(playing()[0]?.started).toBe(10);
  });

  it('stops at the end, ready to play again from the start', async () => {
    const transport = new Transport();
    transport.load(buffer(5));
    await transport.play();

    nodes[0]?.onended?.();

    expect(transport.getState().playing).toBe(false);
    expect(transport.position()).toBe(0);
  });

  it('starts only the latest of two quick presses', async () => {
    const transport = new Transport();
    transport.load(buffer(5));
    const first = transport.play();
    transport.pause();
    await first;

    expect(nodes).toHaveLength(0);
    expect(transport.getState().playing).toBe(false);
  });

  it('tells its listeners about every change', () => {
    const transport = new Transport();
    const listener = vi.fn();
    const unsubscribe = transport.subscribe(listener);
    transport.load(buffer(5));
    transport.seek(1);
    unsubscribe();
    transport.reset();

    expect(listener).toHaveBeenCalledTimes(2);
    expect(transport.getState()).toEqual({ playing: false, loaded: false, duration: 0 });
  });
});
