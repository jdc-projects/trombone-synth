# Cost log

Runpod spend on training and on new billable resources, newest last. Routine serving (deploy smoke
renders, demo use) is not logged step by step; the total spent is the starting balance less the
current one. Rules: [budget](../specs/operations/budget.md).

| Date       | Step                                                                                                | Cost (USD) | Balance after   |
| ---------- | --------------------------------------------------------------------------------------------------- | ---------- | --------------- |
| 2026-11-29 | Repository scaffolding                                                                              | 0.00       | not yet checked |
| 2026-11-30 | Starting balance read                                                                               | 0.00       | 200.00          |
| 2026-11-30 | Smoke run 1, A5000: failed fetching the commit (token could not see the repository); estimated      | 0.01       | 200.00          |
| 2026-11-30 | Smoke run 2, A4000: published model-professional-3d31f3fe4ca214fc-smoke                             | 0.03       | 199.98          |
| 2026-11-30 | Smoke run 3, RTX 2000 Ada: deliberate failure (--dev), no pod left; estimated                       | 0.00       | 199.96          |
| 2026-11-30 | Smoke run 4, RTX 2000 Ada, from GitHub Actions: published model-professional-3d31f3fe4ca214fc-smoke | 0.02       | 199.93          |
| 2026-11-30 | Full training, RTX 4090: model-professional-3d31f3fe4ca214fc (30000 steps, 31 min)                  | 0.45       | 199.51          |
| 2026-11-30 | First deploy of the inference endpoint, on CPU: workers starting and the smoke render               | 0.04       | 199.47          |
| 2026-11-30 | CPU benchmark, 6 renders of a 60 s melody on the endpoint (decision 0017)                           | 0.00       | 199.47          |
| 2026-11-30 | CPU thread benchmark, 6 renders on a temporary endpoint, deleted after (decision 0017)              | 0.01       | 199.46          |
| 2026-11-30 | GPU endpoint: first workers, smoke render and 6 benchmark renders of a 60 s melody                  | 0.02       | 199.44          |
| 2026-12-01 | Deploy of the web redesign (#40): the smoke render on the GPU endpoint                              | 0.01       | 199.43          |
| 2026-12-01 | Pitch tracker comparison (decision 0019), A5000 pod for 9.5 min, terminated after                   | 0.04       | 199.34          |
| 2026-12-01 | Training model-mine-ad3f06f614041a1d-smoke (NVIDIA RTX A5000)                                       | 0.03       | 199.29          |
| 2026-12-01 | Training model-mine-ad3f06f614041a1d (NVIDIA GeForce RTX 3090)                                      | 0.40       | 198.90          |

**Total spent: $1.06**
