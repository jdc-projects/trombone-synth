# 0019: pYIN for pitch tracking

**State:** decided. Supersedes [0012](0012-pitch-tracker.md).

## Context

0012 left the tracker open until it could be compared on real glissandi. On 2026-12-01 each
candidate tracked the three glissando takes (`recordings/<voice>/<voice>_08_glissandi.flac`: slow
and fast slides over five partials, scoops and falls) and synthetic glides of known pitch, at the
pipeline's 250 frames a second from 16 kHz audio between 50 and 1500 Hz. The neural trackers ran
on a Runpod RTX A5000 pod. The [script, plots and figures](0019-pitch-tracker/) are kept; the pod's cost is in the
[cost log](../logs/cost-log.md).

| Tracker             | Jumps over 100 cents a minute (open, cup, Harmon) | Fast synthetic slides, 95th percentile error | Notes                                                      |
| ------------------- | ------------------------------------------------- | -------------------------------------------- | ---------------------------------------------------------- |
| pYIN (librosa)      | 0, 0, 0                                           | 10 cents                                     | Follows every slide in every voice                         |
| torchfcpe           | 0, 0, 0                                           | 17 cents                                     | As clean; most accurate on held notes                      |
| torchcrepe, Viterbi | 0, 75, 1                                          | 21 cents                                     | Jumps an octave mid-slide in the cup mute; slow on the CPU |
| torchcrepe, arg max | 2, 81, 14                                         | 15 cents                                     | The same octave errors, more often                         |
| PESTO               | 121, 122, 14                                      | 16 cents                                     | Its confidence leaves most muted frames unvoiced           |
| PENN                | 54, 145, 182                                      | 37 cents                                     | Scattered octave errors throughout                         |

A jump is a change of over 100 cents between neighbouring sounding frames; a glissando has none.
No tracker flattens a slide: Viterbi decoding at 4 ms frames still allows 12 bins (240 cents) a
frame, far faster than a slide moves.

## Decision

Keep pYIN, as the provisional pipeline already used it: no jumps or octave errors on any voice, the
closest to the truth on the fastest slides, and no new dependency, since it is librosa's. torchfcpe
was as clean, but it needs torchaudio, whose last release (2.11) pins an older PyTorch than the
locked 2.15. Model B (`model-professional-3d31f3fe4ca214fc`) was trained on pYIN's curves, so it
needs no retraining. A regression test holds pYIN to a synthetic glide of known pitch.

## Options

| Option     | Pros                                                     | Cons                                                                                     |
| ---------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| pYIN       | Clean on every take; best on fast slides; already in use | About 0.1 s of CPU per second of audio                                                   |
| torchcrepe | Widely used                                              | Octave jumps on the cup mute; needs torchaudio; about 60 times real time on a laptop CPU |
| torchfcpe  | Fast; clean on every take                                | Needs torchaudio, which holds PyTorch back; small user base                              |
| PESTO      | Lightweight                                              | Unreliable voicing and octave jumps on the mutes                                         |
| PENN       | Recent                                                   | Octave errors on every voice; needs a CUDA or MPS build of its decoder                   |
