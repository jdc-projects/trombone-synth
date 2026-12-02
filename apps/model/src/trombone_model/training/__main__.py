"""
`python -m trombone_model.training professional [--variant larger] [--smoke]`: train and write a
release.
"""

import argparse
import sys
from pathlib import Path

from trombone_model.data.dataset import DATA
from trombone_model.synth.config import VARIANTS
from trombone_model.training.run import Options, plan, run

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("model", choices=["professional", "mine"])
parser.add_argument("--variant", choices=VARIANTS, default="default", help="Which variant")
parser.add_argument("--smoke", action="store_true", help="A few steps through the whole path")
parser.add_argument("--data", type=Path, default=DATA, help="Where datasets are built")
parser.add_argument("--out", type=Path, default=DATA / "runs", help="Where runs are written")
parser.add_argument("--stop-at", type=float, default=float("inf"), help="Unix time to stop by")
parser.add_argument("--launched-at", type=float, help="Unix time the run was launched")
parser.add_argument("--price-per-hour", type=float, help="USD, to record the run's cost")
parser.add_argument("--commit", help="The commit being trained, if git cannot tell")
parser.add_argument("--device", choices=["auto", "cuda", "cpu"], default="auto")
parser.add_argument("--tag", action="store_true", help="Print the release tag and stop")
arguments = parser.parse_args()

options = Options(
    model=arguments.model,
    data=arguments.data,
    out=arguments.out,
    smoke=arguments.smoke,
    variant=arguments.variant,
    stop_at=arguments.stop_at,
    price_per_hour=arguments.price_per_hour,
    launched_at=arguments.launched_at,
    commit=arguments.commit,
    device=arguments.device,
)
if arguments.tag:
    # The only line on stdout, for the launcher; progress goes to stderr.
    print(plan(options, log=lambda line: print(line, file=sys.stderr)).tag)
else:
    run(options)
