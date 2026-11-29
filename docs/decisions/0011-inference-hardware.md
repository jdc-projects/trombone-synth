# 0011: Inference hardware

**State:** open

## Context

A DDSP model is small. Settle by measuring cold start, render time of a 60 s melody and cost per render once Model B exists.

## Options

| Option                    | Pros                               | Cons                                            |
| ------------------------- | ---------------------------------- | ----------------------------------------------- |
| CPU serverless worker     | Likely cheapest; quick to schedule | Render time unknown                             |
| Smallest GPU tier (16 GB) | Fast renders                       | Higher rate; larger image and slower cold start |
