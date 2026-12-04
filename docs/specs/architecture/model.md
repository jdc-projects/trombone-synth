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

## Variants

Each model is trained in four variants, so the network's size and the length of training can be
judged apart. The app offers all four for every voice, defaulting to the original.

| Variant         | Network                    | Steps  | Parameters |
| --------------- | -------------------------- | ------ | ---------- |
| `default`       | 3 layers of 512, GRU 512   | 30,000 | about 5M   |
| `longer`        | As the default             | 90,000 | about 5M   |
| `larger`        | 4 layers of 1024, GRU 1024 | 30,000 | about 22M  |
| `larger-longer` | As the larger              | 90,000 | about 22M  |

- The larger-and-longer variant is there because a bigger network usually needs more steps:
  without it, a larger model that lost could simply have been undertrained.
- Every variant learns from the same data, with the same 1-second excerpts, synth and loss. The
  learning rate decays over however many steps there are.
- A fifth, `second-seed`, repeats the default from another seed. The app never offers it: it
  measures how much two runs of the same settings differ, which any other difference must beat
  before it counts ([evaluation](../testing/model-evaluation.md)). It is deployed to the endpoint
  all the same, for the listening test, where the same holds for what people hear.
- A variant is a small file, `apps/model/configs/variants/<variant>.toml`, applied over the model's
  own. It may change only the network's size, the number of steps and the seed, and a test holds
  it to that. The default variant is the model's file alone, so the releases trained before there
  were variants are still the default.
