#!/usr/bin/env bash
# Temporary: why PyTorch dies with an illegal instruction on the homelab's Xeons. Removed before merge.
set -u
cd apps/model
echo "nproc: $(nproc)"
echo "Distinct flag sets across cores: $(grep '^flags' /proc/cpuinfo | sort -u | wc -l)"
grep -m1 '^flags' /proc/cpuinfo
uv run --locked python -c "import torch; print('capability', torch.backends.cpu.get_cpu_capability()); print(torch.__config__.show()); print('threads', torch.get_num_threads())"
op="import torch; torch.exp(-torch.arange(47999) / 2400.0).sum().item()"
for setting in "" "ATEN_CPU_CAPABILITY=default" "OMP_NUM_THREADS=1" "MKL_ENABLE_INSTRUCTIONS=AVX" "ATEN_CPU_CAPABILITY=default MKL_ENABLE_INSTRUCTIONS=AVX"; do
  crashes=0
  for _ in $(seq 40); do
    env -u ATEN_CPU_CAPABILITY $setting .venv/bin/python -c "$op" 2>/dev/null
    [ $? -eq 132 ] && crashes=$((crashes + 1))
  done
  echo "setting [${setting:-none}]: $crashes/40 illegal instructions"
done
exit 0
