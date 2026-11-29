# 0010: Calling the endpoint

**State:** decided

## Context

Cold starts can take far longer than a render, and the app must explain them.

## Decision

The API uses Runpod `run` and `status`, and the web app polls the API.

## Options

| Option                  | Pros                                  | Cons                                  |
| ----------------------- | ------------------------------------- | ------------------------------------- |
| Run and poll            | Shows progress; no long-held requests | More calls; job state                 |
| `runsync`               | Simplest                              | No progress; times out on slow starts |
| Push (SSE or WebSocket) | Immediate updates                     | More moving parts for a short wait    |
