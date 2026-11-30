# Runpod setup

## Context

Account preparation before any paid work. See [budget](../specs/operations/budget.md).

## Execution

1. In the Runpod console, check the credit balance and that automatic top-up is **off**.
2. Settings → API Keys: create whichever do not yet exist of the three keys described in
   [access and security](../specs/operations/access-and-security.md#secrets), each as restricted as
   the console allows.
3. Store them as [GitHub secrets](github-setup.md). For local training, copy `.env.example` to
   `.env` (ignored by git) and fill in `RUNPOD_TRAINING_API_KEY` and `RELEASE_GITHUB_TOKEN`.
4. If no starting balance is recorded in the [cost log](../logs/cost-log.md), add it.

## Validation

```bash
(set -a; . ./.env; curl -s https://api.runpod.io/v2/billing/balance -H "Authorization: Bearer $RUNPOD_TRAINING_API_KEY")
```

Returns `balanceAmount`.
