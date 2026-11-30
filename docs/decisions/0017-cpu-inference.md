# 0017: CPU inference workers

**State:** decided. Supersedes [0011](0011-inference-hardware.md).

## Context

0011 left the inference hardware open until cold start, the render time of a 60 s melody and the
cost per render could be measured with a trained model. Measured on 2026-11-30 with
`model-professional-3d31f3fe4ca214fc` on the deployed serverless endpoint: 4 vCPU compute-optimised
workers (`cpu5c`, then `cpu3c`), FlashBoot, 30 s idle timeout.

| 60 s melody                                | Render (execution) | Queue and cold start  |
| ------------------------------------------ | ------------------ | --------------------- |
| PyTorch's default threads (6 renders)      | 17.9–21.8 s        | 1.7 s and 8.7 s cold  |
| Threads matched to the 4 vCPUs (6 renders) | 4.7–6.5 s          | 4.6 s and 24.7 s cold |
| Warm, either way                           | as above           | 0.1 s                 |

Inside the container PyTorch sees the host's cores, not the worker's 4 vCPUs, and oversubscribes
them; one thread per vCPU renders three times faster.

Rates from Runpod's catalog: `cpu5c` $0.042 and `cpu3c` $0.036 per vCPU-hour for serverless, so
$0.168 and $0.144 an hour for 4 vCPUs; the smallest GPU tier (16 GB: RTX A4000, A4500, RTX 2000
Ada, RTX 4000 Ada) $0.58 an hour. Workers are billed from start until they stop, including the idle
timeout.

## Decision

CPU: 4 vCPU compute-optimised workers, with PyTorch's threads set to the vCPU count.

- **Cost per render:** a lone 60 s render is about 38 billed seconds (start, ~6 s rendering, 30 s
  idle), $0.0018; one that follows another within the idle timeout, about $0.0003. At the daily cap
  of 100 renders, serving costs at most $0.18 a day.
- **Cold start:** 2–25 s before the render starts, against 0.1 s warm.

The GPU was not benchmarked, because it cannot win on cost at any render speed: its rate is 3.4
times the CPU's, and the 30 s idle timeout alone, $0.0048 on the GPU, costs more than a whole lone
CPU render. It could save about 5 s of rendering, for a CUDA image several gigabytes larger and
slower cold starts.

## Options

| Option                    | Pros                                                  | Cons                                                                                      |
| ------------------------- | ----------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| CPU serverless worker     | $0.0018 a lone render; small image; quick to schedule | ~6 s to render a 60 s melody                                                              |
| Smallest GPU tier (16 GB) | Renders in well under the CPU's ~6 s                  | 3.4 times the rate, so at least $0.0048 a lone render; larger image and slower cold start |
