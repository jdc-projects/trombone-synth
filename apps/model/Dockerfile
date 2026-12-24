# The inference worker. Build from the repository root, with the deployed model releases in
# apps/model/models/<model>/ and <model>-<variant>/ (`npm run models`), or with FIXTURE=1 for
# untrained stand-ins:
#   docker build -f apps/model/Dockerfile .
#
# The image is one stage, so the CUDA build of PyTorch (about 7 GB installed) is stored once: uv is
# mounted for the installs rather than copied in, and keeps no cache. Its image is named so that
# Dependabot updates it; the setup action (.github/actions/setup) runs the same version.
FROM ghcr.io/astral-sh/uv:0.13.13@sha256:b22461f453ec935bce4a4c3f81f6a0b108868936a28d19ba268187a561bb27af AS uv
FROM mirror.gcr.io/library/python:3.15-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 UV_COMPILE_BYTECODE=1 UV_NO_CACHE=1
WORKDIR /repo/apps/model
# The worker never installs packages, so drop pip and the old libraries it carries.
RUN rm -rf /usr/local/lib/python3.15/site-packages/pip* /usr/local/bin/pip*

COPY apps/model/pyproject.toml apps/model/uv.lock apps/model/.python-version ./
# Dependencies first, so a code change does not reinstall them. Serving renders on a GPU, with
# PyTorch's CUDA build, whose wheels bring the CUDA libraries; Runpod's hosts supply the driver.
RUN --mount=type=bind,from=uv,source=/uv,target=/usr/local/bin/uv \
    uv sync --locked --no-default-groups --group cuda --no-install-project
COPY apps/model/src ./src
COPY apps/model/configs ./configs
RUN --mount=type=bind,from=uv,source=/uv,target=/usr/local/bin/uv \
    uv sync --locked --no-default-groups --group cuda
COPY apps/model/models ./models
ARG FIXTURE=0
# One thread: MKL can die with an illegal instruction on build hosts without AVX2.
RUN if [ "$FIXTURE" = 1 ]; then OMP_NUM_THREADS=1 .venv/bin/python -m trombone_model.serving.fixture models; fi

# Security fixes Debian has published but the base image does not carry yet. The build passes the
# date, so a reused layer cannot keep older fixes than the build's day (scripts/src/image-build.ts);
# they come after PyTorch, so a new day does not download and upload it again. Unpinned: Debian's
# security archive keeps only each package's latest fix, so a pinned version would stop installing
# once a newer one is published, and --only-upgrade leaves a package the base image already has.
# Retried, as a failed build makes the deploy build again without the cache (scripts/src/release.ts).
ARG OS_UPDATES
# hadolint ignore=DL3008
RUN printf 'Acquire::Retries "5";\nAcquire::http::Timeout "15";\n' > /etc/apt/apt.conf.d/80-retries \
    && apt-get update \
    && apt-get install --yes --no-install-recommends --only-upgrade libzstd1 libssl3t64 openssl \
        openssl-provider-legacy login.defs passwd \
    && rm -rf /var/lib/apt/lists/*

COPY packages/contracts/generated/inference-request.schema.json /repo/packages/contracts/generated/
ENV TROMBONE_MODELS=/repo/apps/model/models
USER 1000
# Runpod runs the queue worker, which serves no HTTP to check; the deploy starts the image on the
# SDK's local server instead and probes that (scripts/src/image-start.ts).
# checkov:skip=CKV_DOCKER_2:a queue worker has no health endpoint
HEALTHCHECK NONE
CMD ["/repo/apps/model/.venv/bin/python", "-m", "trombone_model.serving"]
