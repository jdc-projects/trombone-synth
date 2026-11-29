# 0001: Repository visibility

**State:** decided

## Context

The submission needs a public repository. CI runs on the organisation's self-hosted runners, which are privileged pods inside the homelab. On the current GitHub plan, branch protection is only available to public repositories.

## Decision

Private during development. Making it public, with hardening, is a ticket before submission. Chosen by the project owner. Until then `trunk` is protected by convention only.

## Options

| Option                        | Pros                               | Cons                                                                   |
| ----------------------------- | ---------------------------------- | ---------------------------------------------------------------------- |
| Private until submission      | No fork-PR exposure while building | No branch protection yet; image and release downloads need credentials |
| Public now, self-hosted CI    | Branch protection from the start   | Fork PRs could target homelab runners                                  |
| Public now, hosted CI for PRs | Safer for forks                    | Departs from the self-hosted runner requirement                        |
