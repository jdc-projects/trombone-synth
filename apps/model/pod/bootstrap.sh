#!/usr/bin/env bash
# The training pod's command, sent inline by the launcher because it must run before the clone.
# It guarantees the pod is terminated, not merely stopped, however it ends: see
# docs/specs/architecture/training.md#never-leave-a-pod-running.
#
# Set by the launcher: TROMBONE_DEADLINE (Unix time), TROMBONE_REPOSITORY (owner/name),
# TROMBONE_COMMIT, RELEASE_GITHUB_TOKEN and TROMBONE_TERMINATE_KEY (Runpod secrets), and the run's
# settings, which pod/train.sh reads. Set by Runpod: RUNPOD_POD_ID and RUNPOD_API_KEY.
set -uo pipefail

api=${TROMBONE_RUNPOD_API:-https://api.runpod.io}
state=${TROMBONE_STATE:-/state}
work=${TROMBONE_WORK:-/work}

log() { printf '%s bootstrap: %s\n' "$(date -u +%FT%TZ)" "$*"; }

terminate() {
  local status=$?
  trap - EXIT TERM INT HUP
  log "exiting with $status; terminating pod $RUNPOD_POD_ID"
  local attempt key code
  for attempt in 1 2 3 4 5 6 7 8; do
    # The pod's own key first, in case Runpod scopes it to the pod; then the training key.
    for key in "${RUNPOD_API_KEY:-}" "${TROMBONE_TERMINATE_KEY:-}"; do
      [[ -n $key ]] || continue
      code=$(curl -sS -m 30 -o /dev/null -w '%{http_code}' -X DELETE \
        -H "Authorization: Bearer $key" "$api/v2/pods/$RUNPOD_POD_ID") || code=000
      if [[ $code == 204 || $code == 404 ]]; then
        log 'terminated'
        exit "$status"
      fi
      log "termination answered $code"
    done
    sleep $((attempt * ${TROMBONE_RETRY_SECONDS:-5}))
  done
  log 'could not terminate; the reaper will'
  exit "$status"
}
trap terminate EXIT
child=
# Forwarded to the training, which timeout passes on to everything it started.
trap '[[ -n $child ]] && kill -TERM "$child" 2>/dev/null; exit 143' TERM INT HUP

# The container disk is wiped when a container restarts, but this volume is not, so a second
# start finds the mark of the first and stops instead of training, and billing, again.
if [[ -e $state/attempted ]]; then
  log 'a previous attempt already ran'
  exit 1
fi
mkdir -p "$state" && touch "$state/attempted" || exit 1

now=$(date +%s)
if ((now >= TROMBONE_DEADLINE)); then
  log 'started after the deadline'
  exit 1
fi

# Everything else runs under one hard limit, ending at the absolute deadline. It runs in the
# background so that a signal interrupts `wait` here at once.
timeout --kill-after=30 $((TROMBONE_DEADLINE - now)) bash -euo pipefail -c '
  # Only the commit itself, with the credential given to these git commands alone: the
  # repository is private, and the commit may be on any branch.
  auth=$(printf "x-access-token:%s" "$RELEASE_GITHUB_TOKEN" | base64 | tr -d "\n")
  mkdir -p "$0" && cd "$0"
  git init --quiet
  git -c http.extraHeader="Authorization: Basic $auth" fetch --quiet --depth=1 \
    "https://github.com/$TROMBONE_REPOSITORY.git" "$TROMBONE_COMMIT"
  git checkout --quiet --detach FETCH_HEAD
  exec bash apps/model/pod/train.sh
' "$work" &
child=$!
wait "$child"
