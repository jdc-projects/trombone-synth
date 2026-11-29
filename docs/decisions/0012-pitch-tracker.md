# 0012: Pitch tracker

**State:** open

## Context

Tracking must keep glissandi intact. Settle by comparing candidates on slides once glissando audio exists, before Model A is trained.

## Options

| Option     | Pros                         | Cons                                            |
| ---------- | ---------------------------- | ----------------------------------------------- |
| torchcrepe | Widely used; accurate        | Viterbi decoding may smooth fast slides; slower |
| torchfcpe  | Fast                         | Smaller user base                               |
| PESTO      | Lightweight, self-supervised | Less proven on brass                            |
| PENN       | Recent, accurate             | Less maintained                                 |
