/** What the transport is doing, for React to render. Replaced, never changed, on every change. */
export interface TransportState {
  playing: boolean;
  /** A sound is loaded to play. */
  loaded: boolean;
  /** Seconds in the loaded sound, or in the last one while none is loaded. */
  duration: number;
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/**
 * One playhead shared by every source. Loading another source's sound while playing carries on
 * from the same moment, so sources can be compared bar by bar.
 */
export class Transport {
  #context: AudioContext | null = null;
  #buffer: AudioBuffer | null = null;
  #node: AudioBufferSourceNode | null = null;
  /** The context time at which the sound's start played, while a node plays. */
  #startedAt = 0;
  /** Where the playhead rests while nothing plays. */
  #offset = 0;
  /** Each press supersedes any start still waiting for the audio device. */
  #press = 0;
  #state: TransportState = { playing: false, loaded: false, duration: 0 };
  readonly #listeners = new Set<() => void>();

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  getState = () => this.#state;

  #set(change: Partial<TransportState>) {
    this.#state = { ...this.#state, ...change };
    for (const listener of this.#listeners) listener();
  }

  /** Seconds from the start of the sound. */
  position(): number {
    if (!this.#node || !this.#context) return this.#offset;
    return clamp(this.#context.currentTime - this.#startedAt, 0, this.#state.duration);
  }

  /** Swap in another sound, or none, keeping the playhead where it is. */
  load(buffer: AudioBuffer | null) {
    if (buffer === this.#buffer) return;
    const playing = this.#node !== null;
    const at = this.position();
    this.#stopNode();
    this.#buffer = buffer;
    this.#offset = at;
    if (!buffer) {
      this.#press += 1;
      this.#set({ playing: false, loaded: false });
      return;
    }
    this.#set({ loaded: true, duration: buffer.duration });
    if (playing && at < buffer.duration) this.#startNode(at);
    else if (playing) this.#set({ playing: false });
  }

  async play() {
    const buffer = this.#buffer;
    if (!buffer) return;
    // Created on the first press, as browsers only allow sound after a user gesture.
    const context = this.#context ?? new AudioContext();
    this.#context = context;
    this.#press += 1;
    const press = this.#press;
    this.#set({ playing: true });
    await context.resume();
    if (press !== this.#press || this.#node) return;
    if (this.#offset >= buffer.duration - 0.05) this.#offset = 0;
    this.#startNode(this.#offset);
  }

  pause() {
    this.#press += 1;
    this.#offset = this.position();
    this.#stopNode();
    this.#set({ playing: false });
  }

  toggle() {
    if (this.#state.playing) this.pause();
    else void this.play();
  }

  seek(seconds: number) {
    this.#offset = clamp(seconds, 0, this.#state.duration);
    if (this.#node) {
      this.#stopNode();
      this.#startNode(this.#offset);
    }
    // A new state, so anything showing the position redraws even while paused.
    this.#set({});
  }

  /** Back to the start with nothing loaded, for another melody. */
  reset() {
    this.#press += 1;
    this.#stopNode();
    this.#buffer = null;
    this.#offset = 0;
    this.#set({ playing: false, loaded: false, duration: 0 });
  }

  dispose() {
    this.reset();
    void this.#context?.close();
    this.#context = null;
  }

  #startNode(offset: number) {
    const context = this.#context;
    const buffer = this.#buffer;
    if (!context || !buffer) return;
    const node = new AudioBufferSourceNode(context, { buffer });
    node.connect(context.destination);
    node.onended = () => {
      if (this.#node !== node) return;
      this.#node = null;
      this.#offset = 0;
      this.#set({ playing: false });
    };
    node.start(0, offset);
    this.#node = node;
    this.#startedAt = context.currentTime - offset;
    if (!this.#state.playing) this.#set({ playing: true });
  }

  #stopNode() {
    const node = this.#node;
    this.#node = null;
    if (!node) return;
    node.onended = null;
    node.stop();
  }
}
