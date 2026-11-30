#!/usr/bin/env bash
# Temporary: catch the instruction behind the homelab runners' SIGILL. Never merged.
set -u
sudo apt-get install -y -qq gdb >/dev/null 2>&1 || { echo "gdb install failed"; exit 0; }
cd apps/model
op="import torch; torch.exp(-torch.arange(47999) / 2400.0).sum().item()"
for i in $(seq 150); do
  out=$(gdb -q -batch -ex 'set pagination off' -ex run -ex 'info symbol $pc' -ex 'x/4i $pc' \
    -ex 'bt 25' -ex 'info threads' --args .venv/bin/python -c "$op" 2>&1)
  if grep -q SIGILL <<<"$out"; then
    echo "SIGILL on attempt $i"
    grep -vE '^\[(New|Thread) Thread|Using host libthread|^\[Inferior' <<<"$out" | tail -60
    grep -m1 'model name' /proc/cpuinfo
    exit 0
  fi
done
echo "No SIGILL in 150 attempts under gdb"
