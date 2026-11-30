# 0017: Inference on the 16 GB GPU tier

**State:** decided. Supersedes [0011](0011-inference-hardware.md).

## Context

0011 left the inference hardware open until it could be measured with a trained model. The first
deployment ran on 4 vCPU CPU workers, measured on 2026-11-30 with
`model-professional-3d31f3fe4ca214fc`, rendering a 60 s melody:

| CPU worker                     | Render      | Queue and cold start  |
| ------------------------------ | ----------- | --------------------- |
| PyTorch's default threads      | 17.9–21.8 s | 1.7 s and 8.7 s cold  |
| Threads matched to the 4 vCPUs | 4.7–6.5 s   | 4.6 s and 24.7 s cold |

On cost alone the CPU wins: $0.168 an hour against $0.58 for the smallest GPU tier, and Runpod bills
the idle timeout too, so a lone render is about $0.0018 on the CPU and at least $0.005 on the GPU.
Either way the API's daily cap bounds serving to well under a dollar a day.

## Decision

The GPU. GPU availability is the reason the app uses Runpod, and the cost difference is small in
absolute terms. Workers take one GPU from the 16 GB pool (`AMPERE_16`: RTX A4000, A4500, RTX 2000
Ada, RTX 4000 Ada), falling back to the 24 GB pool (`AMPERE_24`) when it has no capacity, on hosts
with CUDA 13.2 or later for the locked PyTorch build. The measured render and cold-start times and
cost per render are in the [inference spec](../specs/architecture/inference.md#endpoint-settings).

## Options

| Option                    | Pros                                                | Cons                                                      |
| ------------------------- | --------------------------------------------------- | --------------------------------------------------------- |
| CPU serverless worker     | Cheapest, about $0.0018 a lone render; small image  | ~6 s to render a 60 s melody; not what Runpod is here for |
| Smallest GPU tier (16 GB) | Fast renders; the GPUs that are the point of Runpod | 3.4 times the rate; CUDA image several gigabytes larger   |
