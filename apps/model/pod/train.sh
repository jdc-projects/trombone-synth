#!/usr/bin/env bash
# The second stage on the training pod, run by bootstrap.sh from the cloned commit and inside its
# time limit: install the locked environment, train, publish the release.
#
# Reads TROMBONE_MODEL, TROMBONE_VARIANT, TROMBONE_SMOKE (1 or 0), TROMBONE_SUFFIX (tag suffix, possibly empty),
# TROMBONE_TRIGGER (local or actions), TROMBONE_STOP_AT and TROMBONE_LAUNCHED_AT (Unix times),
# TROMBONE_COMMIT and TROMBONE_REPOSITORY.
set -euo pipefail

log() { printf '%s train: %s\n' "$(date -u +%FT%TZ)" "$*"; }

# uv by checksum, so the pod installs exactly what was reviewed.
uv_version=0.13.10
uv_sha256=bf65ac1a0af10f92c522d91ac096c7c0a39657647b155577e7836c2cbbb4526c
log "installing uv $uv_version"
curl -fsSL -o /tmp/uv.tar.gz \
  "https://github.com/astral-sh/uv/releases/download/$uv_version/uv-x86_64-unknown-linux-gnu.tar.gz"
echo "$uv_sha256  /tmp/uv.tar.gz" | sha256sum -c --quiet
tar -xzf /tmp/uv.tar.gz -C /usr/local/bin --strip-components=1

# Installing and training run third-party code, which gets no credentials: only the price and
# publish steps below are given them.
without_credentials() { env -u RELEASE_GITHUB_TOKEN -u TROMBONE_TERMINATE_KEY -u RUNPOD_API_KEY "$@"; }

cd apps/model
log 'installing the locked environment with the CUDA build of PyTorch'
without_credentials uv sync --locked --no-default-groups --group cuda
# Every later command uses that environment as it is: a plain `uv run` would restore the CPU build.
export UV_NO_SYNC=1

smoke=()
[[ $TROMBONE_SMOKE == 1 ]] && smoke=(--smoke)
price=$(uv run python -m trombone_model.training.pod price)
log "training at \$$price an hour"
without_credentials uv run python -m trombone_model.training "$TROMBONE_MODEL" "${smoke[@]}" \
  --variant "${TROMBONE_VARIANT:-default}" \
  --device cuda --out /work/runs \
  --stop-at "$TROMBONE_STOP_AT" --launched-at "$TROMBONE_LAUNCHED_AT" \
  --price-per-hour "$price" --commit "$TROMBONE_COMMIT"

log 'publishing'
uv run python -m trombone_model.training.pod publish /work/runs
