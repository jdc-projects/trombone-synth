# Images pinned outside the apps' Dockerfiles and Compose, gathered here so that Dependabot keeps
# them current. Nothing builds this file: scripts/src/pinned-images.ts and infra/iac/database.tf
# read each image by its stage name.

# Lint and security tools (scripts/src/tool.ts). Docker Hub images are named as on Docker Hub, whose
# tags Dependabot reads; the scripts pull them through a mirror, as the runners share one address
# and would hit Docker Hub's pull limit.
FROM docker.io/rhysd/actionlint:1.7.12@sha256:b1934ee5f1c509618f2508e6eb47ee0d3520686341fec936f3b79331f9315667 AS actionlint
FROM docker.io/hadolint/hadolint:v2.16.1-debian@sha256:951bcea0b2477d88ccee6bb87c5b089a2f7820e47a0690ad57ba3e1595124d90 AS hadolint
FROM docker.io/lycheeverse/lychee:0.24.2@sha256:e2d19e57cf6ab037026f20b8e449a1f30d9d7f81eef4194763aab2eab20bd28d AS lychee
FROM docker.io/zricethezav/gitleaks:v8.30.1@sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f AS gitleaks
FROM ghcr.io/zizmorcore/zizmor:1.33.1@sha256:ecd3ffe6158de1322e05a044ed43749bee12b1dccb7e1a7859bc6ac4b2a1c516 AS zizmor
FROM docker.io/bridgecrew/checkov:3.4.15@sha256:acd111fb24e3d81856817aa2fbd113f39f0d40fcc895fb7670e5421731a053bc AS checkov
FROM docker.io/aquasec/trivy:0.77.0@sha256:6c905f47039ccead7e05e9c452b9a880e02d5a410d7eb6b70fa71fd9f7f54a36 AS trivy

# The training pod (scripts/src/training/launch.ts): the stock image whose CUDA and PyTorch match
# the locked CUDA build of PyTorch; Runpod hosts often cache it. Moves with PyTorch, not alone.
FROM runpod/pytorch:2.2.0-cu1320-torch2150-ubuntu2404@sha256:be2b1487f7e8bf5f9d5c1f8cabbf62538d69e14093378ccc89febfc5ff678e65 AS training

# The app's database (infra/iac/database.tf): the Postgres the local stack and the tests run
# (infra/compose.yaml), as CloudNativePG builds it.
FROM ghcr.io/cloudnative-pg/postgresql:19.0-standard-trixie@sha256:3cf030e4f55fe5cc8f1ca8b8cd8ae0de8f6a3e532500a6d6e4c13131e99f559c AS database
