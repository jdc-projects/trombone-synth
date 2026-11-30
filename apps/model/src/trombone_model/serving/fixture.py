"""
`python -m trombone_model.serving.fixture <folder>`: an untrained stand-in model release, so the
worker can be run and tested end to end before, or without, a trained model. It sounds like noise.
"""

import json
import sys
from pathlib import Path

import torch

from trombone_model.synth import config as settings
from trombone_model.synth import weights
from trombone_model.synth.network import Voice

TAG = "fixture"
PROFESSIONAL = settings.path("professional")


def write(folder: Path, config_file: Path = PROFESSIONAL) -> Path:
    """`folder/professional/` laid out as a deployed release: weights and `run.json`."""
    config = settings.load(config_file)
    torch.manual_seed(config.seed)
    release = folder / config.model
    release.mkdir(parents=True, exist_ok=True)
    weights.save(Voice(config).eval(), release / "model.safetensors")
    (release / "run.json").write_text(json.dumps({"releaseTag": TAG, "model": config.model}) + "\n")
    return release


if __name__ == "__main__":  # pragma: no cover - a command-line wrapper
    print(write(Path(sys.argv[1])))
