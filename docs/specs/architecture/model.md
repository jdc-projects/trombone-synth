# Model

DDSP-style synthesis trained from scratch in PyTorch: a small network drives a harmonic
oscillator bank and filtered noise.

```mermaid
flowchart LR
  f0[f0] --> net
  loud[Loudness] --> net
  voice[Voice id<br/>Model A only] --> net[MLP + recurrent decoder]
  net --> harm[Harmonic amplitudes] --> synth[Additive synth]
  net --> noise[Noise filter bands] --> filt[Filtered noise]
  f0 --> synth
  synth --> mix((+))
  filt --> mix --> reverb[Learned room response] --> audio[Audio 48 kHz]
```

| Setting      | Value                                                                                                  |
| ------------ | ------------------------------------------------------------------------------------------------------ |
| Sample rate  | 48 kHz                                                                                                 |
| Control rate | 250 frames per second                                                                                  |
| Harmonics    | Enough to reach the brightness of the Harmon mute (start at 150); harmonics above Nyquist are silenced |
| Loss         | Multi-resolution STFT                                                                                  |
| Room         | Trainable impulse response, so the dry synth does not have to imitate the room                         |

| Model              | Voices                                   | Data                                            |
| ------------------ | ---------------------------------------- | ----------------------------------------------- |
| B (`professional`) | Professional                             | [External samples](../data/external-samples.md) |
| A (`mine`)         | Open, Cup, Harmon (conditioned on voice) | [Recordings](../data/recordings.md)             |

Both share code and configuration apart from voice conditioning and data. Settings live in
versioned config files, `apps/model/configs/<model>.toml`, whose `[smoke]` table shortens the run
for `--smoke`. Use maintained libraries for losses and audio I/O where they exist: the loss is
auraloss's, weights are safetensors.

| Part     | Detail                                                                                                                           |
| -------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Decoder  | An MLP each for pitch (as a MIDI note) and loudness, a GRU, then an MLP to an overall amplitude, harmonic shares and noise bands |
| Harmonic | Controls interpolated between frame centres; phase summed in double precision so a 60 s melody stays clean                       |
| Noise    | White noise through one linear-phase filter per frame, overlap-added                                                             |
| Training | Random excerpts of training files, validation over every validation file; checkpoints so a run resumes, and a stop time          |
| Metrics  | Losses, and resynthesis of the validation files: median pitch error in cents and loudness error in dB                            |
