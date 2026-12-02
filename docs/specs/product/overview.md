# Product overview

**Trombone Synth** turns a MIDI melody into realistic trombone audio in the author's own sound,
open or muted. The point is expressive playing that a sampled MIDI instrument does badly,
especially slides (glissandi).

It is also a technical case study submission, which requires:

- a model trained on GPUs, deployed as a serverless endpoint (training and serving on Runpod);
- a web app whose backend calls the endpoint and whose frontend calls the backend;
- a public GitHub repository with all code: training, endpoint, backend, frontend;
- a README explaining the training process, what the app does and how it works.

Assessors look for understanding of GPU training, a working endpoint and app, sensible use of the
platform and clear documentation.

## Voices

| Voice               | Training data                      | Model                                                       |
| ------------------- | ---------------------------------- | ----------------------------------------------------------- |
| Professional (open) | Free professional trombone samples | B: its own model                                            |
| Open                | Own recordings, about 10 min       | A: one model for the three own voices, conditioned on voice |
| Cup mute            | Own recordings, about 9 min        | A                                                           |
| Harmon mute         | Own recordings, about 9 min        | A                                                           |

Model B is built first: its data exists already, so it proves the pipeline. Model A reuses the same
pipeline and settings.

Model B shows the effect of training data, not "me versus a professional". It learns from isolated
notes rather than phrases, so it should have a cleaner sustained tone but weaker slides and legato.
The published write-up must say so.

## Using the app

- Pick a melody from the library (works immediately) or upload a MIDI file (secondary).
- Play the same melody through any source, switching between them as it plays to compare:

| Source                                    | Rendered | Purpose                           |
| ----------------------------------------- | -------- | --------------------------------- |
| Sine wave                                 | Browser  | What the notes are                |
| Sampled trombone (General MIDI soundfont) | Browser  | The baseline the models must beat |
| Professional model                        | Endpoint | Model B                           |
| My model: Open, Cup or Harmon             | Endpoint | Model A                           |

- For either model, choose its size (default or larger) and how long it trained (30k or 90k steps),
  to hear whether either makes a difference ([variants](../architecture/model.md#variants)).
- Play, seek and download the result, following the melody on a piano roll.
- Model sources render only when asked, as each render is paid for.
- See the pitch and loudness curves the model received.
- See how many notes were moved by octaves to fit the voice.
- Cold-start waits are explained; the app never just looks stuck.
- For the two test tunes, the real recording is offered beside the renders.

The browser sources cost nothing to serve and show what the trained models add.

## Constraints

- Spending is capped: see [budget](../operations/budget.md).
- One note at a time.

## Out of scope

Audio input (such as humming), real-time synthesis, blending between voices, polyphony.
