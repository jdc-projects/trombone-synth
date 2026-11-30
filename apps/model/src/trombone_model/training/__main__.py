"""`python -m trombone_model.training professional [--smoke]`: train and write a release."""

import argparse
from pathlib import Path

from trombone_model.data.dataset import DATA
from trombone_model.training.run import Options, run

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("model", choices=["professional", "mine"])
parser.add_argument("--smoke", action="store_true", help="A few steps through the whole path")
parser.add_argument("--data", type=Path, default=DATA, help="Where datasets are built")
parser.add_argument("--out", type=Path, default=DATA / "runs", help="Where runs are written")
parser.add_argument("--stop-at", type=float, default=float("inf"), help="Unix time to stop by")
parser.add_argument("--price-per-hour", type=float, help="USD, to record the run's cost")
parser.add_argument("--commit", help="The commit being trained, if git cannot tell")
arguments = parser.parse_args()

run(
    Options(
        model=arguments.model,
        data=arguments.data,
        out=arguments.out,
        smoke=arguments.smoke,
        stop_at=arguments.stop_at,
        price_per_hour=arguments.price_per_hour,
        commit=arguments.commit,
    )
)
