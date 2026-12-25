# 0026: Inference on three GPU pools

**State:** decided. Supersedes [0017](0017-gpu-inference.md).

## Context

0017 chose the GPU, from the 16 GB pool or the 24 GB one. A worker is tied to a host, and is
throttled while other customers use that host's GPUs. On 2026-12-25 six of the endpoint's seven
workers were throttled, over four card types (L4, RTX A4000, A4500 and 2000 Ada), and a short render
waited over two minutes for one to start.

## Decision

Still one GPU a worker, on hosts with CUDA 13.2 or later for the locked PyTorch build, now from three
pools: 16 GB (`AMPERE_16`), 24 GB (`AMPERE_24`) and the RTX 4090 (`ADA_24`). More kinds of card make it
less likely that all are busy, though they still can be.

The pools are listed cheapest first. Runpod's sources disagree on whether that counts: its
[endpoint guide](https://docs.runpod.io/serverless/endpoints/endpoint-configurations) describes a list
in priority order, its API reference whichever pool has capacity. So a 4090 may serve while a cheaper
card is free, and the costs here allow for it. At $0.00031 a second a lone cold render there costs about
$0.02, and two workers busy around the clock about $54 a day. That bound replaces the $28 in
[0021](0021-no-daily-render-cap.md), whose decision stands.

## Options

| Option                          | Pros                                                 | Cons                                                                                   |
| ------------------------------- | ---------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Add the RTX 4090, $1.12 an hour | Another kind of card; the cheapest pool not yet used | Nearly twice the rate of the 16 GB pool; may be used when it need not be               |
| Add the A6000 and A40, $1.22    | Two more kinds of card                               | Dearer, for 48 GB of memory the model does not need                                    |
| Keep two pools, $0.58 and $0.68 | Cheapest                                             | Renders wait minutes when both are busy                                                |
| More maximum workers            | More hosts to be placed on                           | Raises the bound on spending as much, on the same kinds of card                        |
| An active worker                | Never waits                                          | Paid for around the clock, which the [budget](../specs/operations/budget.md) rules out |
