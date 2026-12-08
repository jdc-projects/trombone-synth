# Images pinned outside the apps' Dockerfiles and Compose, gathered here so that Dependabot keeps
# them current. Nothing builds this file: scripts/src/pinned-images.ts and infra/iac/database.tf
# read each image by its stage name.

# Lint and security tools (scripts/src/tool.ts). Docker Hub images are named as on Docker Hub, whose
# tags Dependabot reads; the scripts pull them through a mirror, as the runners share one address
# and would hit Docker Hub's pull limit.
FROM docker.io/rhysd/actionlint:1.7.12@sha256:b1934ee5f1c509618f2508e6eb47ee0d3520686341fec936f3b79331f9315667 AS actionlint
FROM docker.io/hadolint/hadolint:v2.15.1-debian@sha256:9a3944b7fddcb947d1ffd90829ac1a6e5c30479223358f249d8b96c7d0019e27 AS hadolint
FROM docker.io/lycheeverse/lychee:0.24.2@sha256:e2d19e57cf6ab037026f20b8e449a1f30d9d7f81eef4194763aab2eab20bd28d AS lychee
FROM docker.io/zricethezav/gitleaks:v8.30.1@sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f AS gitleaks
FROM ghcr.io/zizmorcore/zizmor:1.33.1@sha256:ecd3ffe6158de1322e05a044ed43749bee12b1dccb7e1a7859bc6ac4b2a1c516 AS zizmor
FROM docker.io/bridgecrew/checkov:3.4.12@sha256:a1953c4c33200d97bc71f740048cae5a5afa8a38fdd8f8fb82842e1e3071e3fb AS checkov
FROM docker.io/aquasec/trivy:0.76.2@sha256:8f6bb947dbc528902e11f2f5be52f7b519f6a39d5d148f41166f2040499768fb AS trivy

# The training pod (scripts/src/training/launch.ts): the stock image whose CUDA and PyTorch match
# the locked CUDA build of PyTorch; Runpod hosts often cache it. Moves with PyTorch, not alone.
FROM runpod/pytorch:2.2.0-cu1320-torch2150-ubuntu2404@sha256:be2b1487f7e8bf5f9d5c1f8cabbf62538d69e14093378ccc89febfc5ff678e65 AS training

# The app's database (infra/iac/database.tf): the Postgres the local stack and the tests run
# (infra/compose.yaml), as CloudNativePG builds it.
FROM ghcr.io/cloudnative-pg/postgresql:19.0-standard-trixie@sha256:9a7265791a44b34f03d87782b3e727b2b5ced6e0cad518ed14818bd25265a587 AS database
