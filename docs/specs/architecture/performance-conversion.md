# MIDI to performance

The models learned from curves measured on real playing. MIDI is far cleaner, so the conversion
must shape it to look like playing. This is the key piece of engineering. It lives in
`packages/performance` as pure functions.

**Input**: a MIDI file, a voice and that voice's [manifest](../data/model-artefacts.md).
**Output**: `f0Hz` and `loudnessDb` at 250 frames per second, from the start of the file until the
last note has died away (at most 60 s), plus counts of the notes moved and clamped.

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
   slide spans up to six semitones. Resetting all controllers (CC 121) centres the bend.
4. **Range.** Move out-of-range notes by the fewest whole octaves into the range the voice was
   trained on, counting the pitch each note reaches through its bends. Notes joined by a slide (a
   run of legato notes) move together. If no octave fits a whole slide, centre it on the range,
   clamp what still sticks out and report those notes as clamped. **Never extrapolate:** every
   output pitch is held within the range. Count moved notes and tell the user.
5. **Transitions.** Each note's pitch moves from wherever the last note left it, following the
   voice's slurred shape after a legato change and its tongued shape otherwise, then follows its
   bends. Through rests, hold the previous pitch so the model input stays continuous; a bend that
   arrives as a note ends is not followed.
6. **Loudness.** Velocity sets the level within the voice's measured loudness range, scaled by
   expression (CC 11) and channel volume (CC 7) when present, as fractions of full. Each note rises
   from wherever the last left it, through the attack shape (the slurred shape when legato), and
   from its end falls through the release shape towards the silence floor. Before a tongued note
   the release starts early enough to leave the voice's tongued gap, so even a re-tongued repeat
   is heard, though never in the first half of the time before the next note. A melody that runs to
   the 60 s limit releases early enough to die away within it; notes starting later are left
   out.
