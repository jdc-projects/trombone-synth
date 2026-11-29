import { describe, expect, it } from 'vitest';

import { encodeWav } from './wav.ts';

const text = (view: DataView, offset: number, length: number) =>
  String.fromCharCode(...Array.from({ length }, (_, i) => view.getUint8(offset + i)));

describe('encodeWav', () => {
  it('writes a 16-bit mono PCM header for the sample rate', () => {
    const view = new DataView(encodeWav(new Float32Array(3), 48_000));

    expect(text(view, 0, 4)).toBe('RIFF');
    expect(view.getUint32(4, true)).toBe(36 + 6);
    expect(text(view, 8, 8)).toBe('WAVEfmt ');
    expect([view.getUint16(20, true), view.getUint16(22, true)]).toEqual([1, 1]);
    expect(view.getUint32(24, true)).toBe(48_000);
    expect(view.getUint32(28, true)).toBe(96_000);
    expect([view.getUint16(32, true), view.getUint16(34, true)]).toEqual([2, 16]);
    expect(text(view, 36, 4)).toBe('data');
    expect(view.getUint32(40, true)).toBe(6);
    expect(view.byteLength).toBe(50);
  });

  it('scales samples to 16 bits and clips anything louder than full scale', () => {
    const view = new DataView(encodeWav(Float32Array.from([0, 1, -1, 0.5, 2, -2]), 8000));
    const samples = Array.from({ length: 6 }, (_, i) => view.getInt16(44 + 2 * i, true));

    expect(samples).toEqual([0, 32767, -32767, 16384, 32767, -32767]);
  });
});
