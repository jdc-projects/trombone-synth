# Trombone Synth

Hear any melody played on trombone in my own sound, open or muted, and compare it with a
professional player and a standard MIDI trombone.

A small DDSP model, trained from scratch on recordings of me playing, turns pitch and loudness
curves into audio. The aim is expressive playing that sampled instruments do badly, especially
slides.

## Try it

The app is deployed behind a login; its address and credential are shared with reviewers
privately.

1. Pick a melody from the library, or drop in a MIDI file of your own (one note at a time, up to
   60 s).
2. Choose a source: a pitch reference, a sampled trombone, the professional model, or my model in
   an open, cup or Harmon voice. The two test tunes, _Low Tide_ and _Clockwork_, also offer my
   real recordings.
3. Press play and switch sources as it plays to compare them. A model's first render after a
   quiet spell waits a little while the GPU starts; the app says so. Every render is kept, so it
   plays at once next time.

The app's **How it works** page tells the same story as this README for listeners, with links that
open each test tune in each voice.

## How it works

```mermaid
flowchart LR
  midi[MIDI melody] --> curves[Pitch and loudness curves<br/>TypeScript]
  curves --> model[DDSP model<br/>Runpod serverless]
  model --> audio[Trombone audio]
  recordings[Recordings] --> training[Training<br/>Runpod GPU pod] --> model
```

1. **MIDI becomes curves.** The melody becomes pitch and loudness curves, 250 frames a second,
   with slides drawn as slides and notes outside a voice's range moved by octaves. This runs in
   TypeScript in the API, from the same code the evaluation uses.
2. **A model plays the curves.** A DDSP decoder (MLPs and a GRU, about 5 million parameters)
   drives 150 harmonic oscillators and filtered noise, then a learned room response, at 48 kHz.
3. **On a GPU, only when asked.** The API sends the curves to a Runpod serverless endpoint that
   scales to zero, waits for the audio, and keeps it in object storage.

### Two models

| Model        | Voices             | Trained on                                                              |
| ------------ | ------------------ | ----------------------------------------------------------------------- |
| Professional | Professional, open | About 10 min of free samples by a professional player: isolated notes   |
| Mine         | Open, cup, Harmon  | About 28 min of me playing exercises, glissandi and free playing, mixed |

**The professional model shows the effect of training data, not "me against a professional".**
Isolated notes never move from one pitch to the next, so it has seen no slides or legato and
should be weaker exactly where a trombone is most expressive. Its samples were also recorded in a
different room through a different microphone.

### Training

Each model trains from scratch on a short-lived Runpod GPU pod. The launcher refuses unpushed
code and a low balance; the pod clones the commit, prepares the data, trains for 30,000 steps on
batches of sixteen 1 s excerpts, publishes the weights and metrics as a GitHub release, and
terminates itself. A smoke run of a few steps on a cheap GPU goes first. The deployed release of
each model is pinned in `models.lock.json`, and every run is in the
[experiment log](docs/logs/experiment-log.md).

The curves the model learns from are measured from the recordings (pYIN pitch, A-weighted
loudness) with the same definitions the app uses for MIDI, and the loss compares spectra at six
resolutions. Training took 25 min on an RTX 4090 for the professional model and 43 min on an RTX
3090 for mine.

Details: [product](docs/specs/product/overview.md) ·
[architecture](docs/specs/architecture/overview.md) ·
[training](docs/specs/architecture/training.md) ·
[evaluation](docs/specs/testing/model-evaluation.md).

## Results

What the numbers say, and what they cannot:

- **My model sounds most like me.** Against my own recordings of the two test tunes, which no
  model trained on, the matching voice of my model is the closest source in every case. The
  professional model and my open and cup voices are always closer than the sampled trombone; my
  Harmon voice is not, once, against my cup recording of Clockwork. This is partly the recording chain: my model
  learned my room and microphone as well as my playing, so it is not a fair contest of players.
- **The professional model is weaker on slides,** as expected from training on isolated notes.
  Both models hold steady pitches equally well, but while the pitch moves, one frame in ten of the
  professional model's is off by more than a semitone, against about a third of a semitone for
  mine. Mine also follows loudness more closely.
- **Resynthesis is close for every voice,** with pitch within pYIN's resolution and median
  loudness within about a decibel and a half. The cup mute is the hardest to reproduce. My cup and Harmon voices have no
  validation takes (the split is by file, and none of theirs fell into it), so their only
  held-out audio is the two test tunes: a little over a minute each.
- **Small and unblinded:** two tunes, one player, and spectral distance rather than ears. No
  listening test was run. To hear the difference, open a test tune in the app and switch between
  the renders and the recording.

<!-- evaluation:start -->

Generated by `npm run evaluate` from `model-mine-ad3f06f614041a1d`, `model-professional-3d31f3fe4ca214fc`. Errors are given as median (90th percentile).

#### Resynthesis

| Voice        | Audio      | Takes | Seconds | Spectral (dB) | Pitch (cents) | Loud (dB)   |
| ------------ | ---------- | ----- | ------- | ------------- | ------------- | ----------- |
| Professional | validation | 96    | 170.4   | 6.52          | 0.00 (10.00)  | 1.43 (3.81) |
| Open         | validation | 26    | 43.2    | 4.52          | 0.00 (10.00)  | 0.62 (1.56) |
| Open         | test tunes | 2     | 69.5    | 5.01          | 0.00 (10.00)  | 0.63 (1.84) |
| Cup          | test tunes | 2     | 65.4    | 7.40          | 0.00 (10.00)  | 0.80 (2.84) |
| Harmon       | test tunes | 2     | 65.7    | 5.53          | 0.00 (10.00)  | 0.80 (2.89) |

#### MIDI renders against my recordings

Spectral distance to the recording, closest in bold.

| Tune      | Recorded in | Sampled | Professional | Open      | Cup       | Harmon    |
| --------- | ----------- | ------- | ------------ | --------- | --------- | --------- |
| low-tide  | Open        | 13.24   | 10.34        | **7.08**  | 7.93      | 10.71     |
| low-tide  | Cup         | 15.79   | 14.56        | 11.17     | **8.90**  | 14.55     |
| low-tide  | Harmon      | 15.77   | 13.63        | 14.14     | 12.81     | **7.42**  |
| clockwork | Open        | 15.29   | 12.97        | **10.06** | 11.65     | 14.63     |
| clockwork | Cup         | 16.97   | 15.98        | 13.74     | **11.78** | 23.41     |
| clockwork | Harmon      | 20.24   | 18.57        | 15.37     | 16.70     | **11.11** |

#### Professional against open

| Model        | Pitch, held (cents) | Pitch, moving (cents) | Loudness (dB) |
| ------------ | ------------------- | --------------------- | ------------- |
| Professional | 5.02 (5.04)         | 8.78 (104.98)         | 1.32 (2.79)   |
| Open         | 5.02 (5.04)         | 9.40 (31.46)          | 0.47 (1.27)   |

| Melody             | Notes moved (professional, open) | Spectral distance between them (dB) |
| ------------------ | -------------------------------- | ----------------------------------- |
| slide-showcase     | 0, 0                             | 13.59                               |
| legato-phrase      | 0, 0                             | 8.14                                |
| b-flat-major-scale | 0, 0                             | 8.64                                |
| f-major-arpeggio   | 0, 0                             | 6.75                                |
| ode-to-joy         | 0, 0                             | 12.52                               |
| twinkle-twinkle    | 0, 0                             | 9.90                                |
| frere-jacques      | 0, 0                             | 9.12                                |
| low-tide           | 0, 0                             | 8.04                                |
| clockwork          | 0, 0                             | 7.19                                |

#### Definitions

- **Spectral distance:** mean absolute difference between 128-band log-mel spectra (2048-sample FFT, 100 frames a second), over frames within 60 dB of the louder signal's peak, after scaling each signal so its 95th-percentile loudness is the same. Recordings and MIDI renders are trimmed of silence and aligned by dynamic time warping on chroma.
- **Pitch error:** cents between the pitch asked for and the pitch pYIN tracks in the render, where both are voiced and the render is above -80 dB. pYIN reports pitch on a grid of tenths of a semitone (10 cents), so smaller errors are not resolved.
- **Loudness error:** dB between the A-weighted loudness asked for and that of the render, where the request sounds.
- **Moving:** the requested pitch changes by more than 1 cent from one frame (4 ms) to the next.

<!-- evaluation:end -->

## Running locally

See [local development](docs/runbooks/local-development.md).

## Cost

Total Runpod spend is **$1.14** of the $200 budget (2026-12-01): $0.85 for the two deployed
training runs, the rest smoke runs, development and serving. It is $200 less the balance that
`npm run runpod:balance` reads; each training run's cost is in the
[experiment log](docs/logs/experiment-log.md). The endpoint never keeps a worker running, and the
API allows at most 100 renders a day and keeps every render, so reviewers' use costs cents.

## Keeping this up to date

`npm run evaluate` rewrites the generated tables here and on the app's How it works page. A test
fails when `models.lock.json` names models the published results are not from, so new models
cannot ship with old results. The commentary around the tables, the training figures above and
the total spend are written by hand: check them whenever the results change.

## Repository

| Path                      | Contents                                             |
| ------------------------- | ---------------------------------------------------- |
| `apps/`                   | `web` (Next.js), `api` (NestJS), `model` (Python)    |
| `packages/`               | Shared contracts, MIDI conversion and tooling config |
| `tests/`, `bruno/`        | Cross-app tests and API requests                     |
| `infra/`                  | Routing, local proxy, OpenTofu                       |
| `recordings/`             | Training and test audio                              |
| [`docs/`](docs/README.md) | Specs, decisions, runbooks, logs                     |

## Licence

[GPL-3.0](LICENSE).
