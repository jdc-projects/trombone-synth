#!/usr/bin/env bash
# Temporary: does one OpenMP thread stop the SIGILL in MKL's exp? Never merged.
set -u
cd apps/model
op="import torch; torch.exp(-torch.arange(47999) / 2400.0).sum().item()"
for threads in 1; do
  crashes=0
  for i in $(seq 400); do
    env -u MKL_ENABLE_INSTRUCTIONS ${threads:+OMP_NUM_THREADS=$threads} .venv/bin/python -c "$op" 2>/dev/null
    [ $? -eq 132 ] && crashes=$((crashes + 1)) && echo "illegal instruction on run $i"
    [ $((i % 50)) -eq 0 ] && echo "after $i runs: $crashes illegal instructions"
  done
  echo "OMP_NUM_THREADS=${threads:-unset}: $crashes/400 illegal instructions"
done
