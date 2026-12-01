"""`python -m trombone_model.data <professional|mine>`: build a dataset and report its sources."""

import argparse
from pathlib import Path

from trombone_model.data.dataset import DATA, build
from trombone_model.data.sources import DATASETS

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("dataset", choices=sorted(DATASETS))
parser.add_argument("--data", type=Path, default=DATA, help="Where downloads and datasets go")
arguments = parser.parse_args()

summary = build(arguments.dataset, DATASETS[arguments.dataset](), arguments.data)
for source, total in summary["sources"].items():
    print(
        f"{source}: {total['preparedSeconds'] / 60:.1f} min prepared from "
        f"{total['recordedSeconds'] / 60:.1f} min recorded, {total['takes']} takes"
    )
print(f"Data hash {summary['dataHash']}, splits {summary['splits']}")
print(f"Written to {arguments.data / arguments.dataset}")
