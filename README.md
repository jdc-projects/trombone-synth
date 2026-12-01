# Trombone Synth

Hear any melody played on trombone in my own sound, open or muted, and compare it with a
professional player and a standard MIDI trombone.

A small DDSP model, trained from scratch on recordings of me playing, turns pitch and loudness
curves into audio. The aim is expressive playing that sampled instruments do badly, especially
slides.

> **Status:** deployed behind a login; library melodies or your own MIDI files play as a pitch reference or a sampled trombone, and show the pitch and loudness curves a model would receive. The professional model's training data builds with one command; no model is trained yet. Progress is tracked in
> [issues](https://github.com/jdc-projects/trombone-synth/issues).

## How it will work

```mermaid
flowchart LR
  midi[MIDI melody] --> curves[Pitch and loudness curves<br/>TypeScript]
  curves --> model[DDSP model<br/>Runpod serverless]
  model --> audio[Trombone audio]
  recordings[Recordings] --> training[Training<br/>Runpod GPU pod] --> model
```

Details: [product](docs/specs/product/overview.md) ·
[architecture](docs/specs/architecture/overview.md) ·
[training](docs/specs/architecture/training.md) ·
[evaluation](docs/specs/testing/model-evaluation.md).

## Running locally

See [local development](docs/runbooks/local-development.md).

## Cost

Runpod spend so far is $200 less the balance that `npm run runpod:balance` reads, about $1.10 on
2026-12-01. Each training run's cost is in the [experiment log](docs/logs/experiment-log.md).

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
