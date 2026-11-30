# Runpod setup

## Context

Account preparation before any paid work. See [budget](../specs/operations/budget.md).

## Execution

1. In the Runpod console, check the credit balance and that automatic top-up is **off**.
2. Settings → API Keys: create whichever do not yet exist of the three keys described in
   [access and security](../specs/operations/access-and-security.md#secrets), as **Restricted**
   keys with only these scopes:

   | Key      | Scopes                                                                                     |
   | -------- | ------------------------------------------------------------------------------------------ |
   | Training | `pods:read`, `pods:write`, `billing:read`, `secrets:read`, `secrets:write`, `catalog:read` |
   | Runtime  | The endpoint (invoke), `billing:read`, `pods:read`                                         |
   | Deploy   | `serverless:read`, `serverless:write`, `registries:*`, `secrets:*`, `templates:*`          |

3. Store them as [GitHub secrets](github-setup.md) and in `.env`, copied from `.env.example`
   (ignored by git); `gh secret set -f .env` uploads the whole file.
4. If no starting balance is recorded in the [cost log](../logs/cost-log.md), add it.

## Validation

```bash
(set -a; . ./.env; curl -s https://api.runpod.io/v2/billing/balance -H "Authorization: Bearer $RUNPOD_TRAINING_API_KEY")
```

Returns `balanceAmount`.
