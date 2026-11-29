# 0004: Edge geoblock

**State:** decided

## Context

The homelab ingress module only admits GB by default. Reviewers may be elsewhere.

## Decision

Disable the geoblock for this app; keep CrowdSec and basic auth. Chosen by the project owner.

## Options

| Option   | Pros                   | Cons                                    |
| -------- | ---------------------- | --------------------------------------- |
| Disabled | Reviewers anywhere     | Wider exposure, still behind auth       |
| GB only  | Smaller attack surface | Blocks reviewers abroad or on some VPNs |
