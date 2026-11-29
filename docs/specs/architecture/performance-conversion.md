# MIDI to performance

The models learned from curves measured on real playing. MIDI is far cleaner, so the conversion
must shape it to look like playing. This is the key piece of engineering. It lives in
`packages/performance` as pure functions.

**Input**: a MIDI file, a voice and that voice's [manifest](../data/model-artefacts.md).
**Output**: `f0Hz` and `loudnessDb` at 250 frames per second, plus a report of notes moved.

## Steps

```mermaid
flowchart LR
  parse[Parse MIDI] --> mono[One note at a time] --> bend[Apply pitch bend]
  bend --> range[Fit voice range] --> shape[Shape transitions] --> loud[Loudness envelope]
```

1. **Parse.** Take the first channel that has notes, ignoring the percussion channel.
2. **One note at a time.** Notes starting together: keep the highest. Overlapping notes: the later
   note takes over and the earlier one does not resume; the change is legato, with a short slide
   between the two pitches shaped in step 5. An overlapping repeat of the same pitch is re-tongued.
3. **Pitch bend.** Use the bend range the file declares (RPN 0); without a declaration use the
   MIDI default of ±2 semitones. The project's own example files declare ±12, because a trombone
   slide spans up to six semitones.
4. **Range.** Move out-of-range notes by whole octaves into the range the voice was trained on.
   Notes joined by a slide move together. If no octave fits a whole slide, clamp to the range and
   report it. **Never extrapolate.** Count moved notes and tell the user.
5. **Transitions.** Shape note changes (tongued or slurred) like those measured in the voice's
   training data. Through rests, hold the previous pitch so the model input stays continuous.
6. **Loudness.** Velocity sets the level within the voice's measured loudness range, scaled by
   expression (CC 11) and channel volume (CC 7) when present. Note starts and ends follow the
   attack and release shapes from the manifest. Rests fall to the silence floor.
