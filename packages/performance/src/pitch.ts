const A4_HZ = 440;
const A4_NOTE = 69;

/** Equal-temperament frequency of a MIDI note number; fractional notes express pitch bend. */
export function midiToHz(note: number): number {
  return A4_HZ * 2 ** ((note - A4_NOTE) / 12);
}
