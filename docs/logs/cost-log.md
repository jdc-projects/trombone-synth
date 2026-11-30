# Cost log

Runpod spend, newest last. Limits: [budget](../specs/operations/budget.md).

| Date       | Step                                                                                                | Cost (USD) | Balance after   |
| ---------- | --------------------------------------------------------------------------------------------------- | ---------- | --------------- |
| 2026-11-29 | Repository scaffolding                                                                              | 0.00       | not yet checked |
| 2026-11-30 | Starting balance read                                                                               | 0.00       | 200.00          |
| 2026-11-30 | Smoke run 1, A5000: failed fetching the commit (token could not see the repository); estimated      | 0.01       | 200.00          |
| 2026-11-30 | Smoke run 2, A4000: published model-professional-3d31f3fe4ca214fc-smoke                             | 0.03       | 199.98          |
| 2026-11-30 | Smoke run 3, RTX 2000 Ada: deliberate failure (--dev), no pod left; estimated                       | 0.00       | 199.96          |
| 2026-11-30 | Smoke run 4, RTX 2000 Ada, from GitHub Actions: published model-professional-3d31f3fe4ca214fc-smoke | 0.02       | 199.93          |
| 2026-11-30 | Full training, RTX 4090: model-professional-3d31f3fe4ca214fc (30000 steps, 31 min)                  | 0.45       | 199.51          |

**Total spent: $0.51**
