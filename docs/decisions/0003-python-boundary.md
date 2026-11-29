# 0003: Where Python stops

**State:** decided

## Context

The stack is TypeScript except for model training, but serving also needs the PyTorch model.

## Decision

Python for training, evaluation and a thin inference worker (curves in, audio out). MIDI-to-curves is TypeScript. Chosen by the project owner.

## Options

| Option                    | Pros                                             | Cons                                                          |
| ------------------------- | ------------------------------------------------ | ------------------------------------------------------------- |
| Training and worker       | Model code shared; key logic stays in TypeScript | Evaluation must call the TypeScript conversion                |
| Worker also converts MIDI | Evaluation and serving share it directly         | Central logic leaves the main stack                           |
| ONNX served from Node     | TypeScript end to end                            | Custom Runpod worker protocol; export risk for DSP operations |
