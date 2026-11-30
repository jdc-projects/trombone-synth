# The inference worker. Build from the repository root, with the deployed model releases in
# apps/model/models/<model>/ (`npm run models`), or with FIXTURE=1 for an untrained stand-in:
#   docker build -f apps/model/Dockerfile .
FROM mirror.gcr.io/library/python:3.13-slim AS base
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy
WORKDIR /repo/apps/model
# A security fix Debian has published but the base image does not carry yet.
RUN apt-get update \
    && apt-get install --yes --no-install-recommends --only-upgrade libzstd1=1.5.7+dfsg-1+deb13u1 \
    && rm -rf /var/lib/apt/lists/*

FROM base AS build
COPY --from=ghcr.io/astral-sh/uv:0.13.10@sha256:a3ea1357342c1a4bf9a0c53a3deb1b55379aefa037338d8113d5771efa01774f /uv /usr/local/bin/uv
COPY apps/model/pyproject.toml apps/model/uv.lock apps/model/.python-version ./
# Dependencies first, so a code change does not reinstall them. Serving renders on a GPU, with
# PyTorch's CUDA build, whose wheels bring the CUDA libraries; Runpod's hosts supply the driver.
RUN uv sync --locked --no-default-groups --group cuda --no-install-project
COPY apps/model/src ./src
COPY apps/model/configs ./configs
RUN uv sync --locked --no-default-groups --group cuda
COPY apps/model/models ./models
ARG FIXTURE=0
RUN if [ "$FIXTURE" = 1 ]; then .venv/bin/python -m trombone_model.serving.fixture models; fi

FROM base AS runtime
# The worker never installs packages, so drop pip and the old libraries it carries.
RUN rm -rf /usr/local/lib/python3.13/site-packages/pip* /usr/local/bin/pip*
COPY packages/contracts/generated/inference-request.schema.json /repo/packages/contracts/generated/
COPY --from=build /repo/apps/model /repo/apps/model
ENV TROMBONE_MODELS=/repo/apps/model/models
USER 1000
# Runpod runs the queue worker, which serves no HTTP to check; the deploy starts the image on the
# SDK's local server instead and probes that (scripts/src/image-start.ts).
# checkov:skip=CKV_DOCKER_2:a queue worker has no health endpoint
HEALTHCHECK NONE
CMD ["/repo/apps/model/.venv/bin/python", "-m", "trombone_model.serving"]
