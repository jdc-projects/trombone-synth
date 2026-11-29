# 0006: How guardrail tools run

**State:** decided

## Context

Most linters and scanners are not npm packages and must behave the same on a laptop and on runners.

## Decision

Run them from pinned container images through `scripts/src/tool.ts`; Opengrep, which has no image, is a checksummed release binary. Opengrep uses the security rules of a pinned `opengrep-rules` commit. OpenTofu is installed natively.

## Options

| Option                         | Pros                              | Cons                                       |
| ------------------------------ | --------------------------------- | ------------------------------------------ |
| Pinned containers              | Identical everywhere; no installs | Needs Docker; first run pulls images       |
| Host installs (Homebrew, apt)  | Faster start                      | Version drift; setup work on every machine |
| Marketplace actions in CI only | Little code                       | Gates cannot run locally                   |
