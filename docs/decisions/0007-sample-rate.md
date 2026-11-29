# 0007: Synthesis sample rate

**State:** decided

## Context

At least 24 kHz is required: much of the Harmon mute's character is high in frequency. Recordings are 48 kHz.

## Decision

48 kHz.

## Options

| Option | Pros                                            | Cons                           |
| ------ | ----------------------------------------------- | ------------------------------ |
| 48 kHz | No resampling of own recordings; full bandwidth | More harmonics and slower loss |
| 32 kHz | Cheaper; keeps up to 16 kHz                     | Resampling everywhere          |
| 24 kHz | Cheapest                                        | Loses everything above 12 kHz  |
