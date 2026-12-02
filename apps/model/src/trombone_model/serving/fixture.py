"""
`python -m trombone_model.serving.fixture <folder>`: untrained stand-in model releases, so the
worker can be run and tested end to end before, or without, trained models. They sound like noise.
The professional stand-in has no manifest, so the API converts for it with provisional values; my
model's gives each voice its own range, so the conversion's per-voice handling can be seen.
"""

import json
import sys
from pathlib import Path
from typing import Any

import torch

from trombone_model.data import features
from trombone_model.synth import config as settings
from trombone_model.synth import weights
from trombone_model.synth.network import Voice

TAG = "fixture"
PROFESSIONAL = settings.path("professional")
MINE = settings.path("mine")

# Lowest and highest notes of my voices' stand-ins: the cup's starts at E3, the Harmon's ends at F4.
RANGES = {"open": (40, 70), "cup": (52, 70), "harmon": (40, 65)}
_SHAPE = {"seconds": 0.05, "progress": [0.0, 0.6, 1.0]}


def _manifest(voices: tuple[str, ...]) -> dict[str, Any]:
    return {
        "schemaVersion": 1,
        "model": "mine",
        "sampleRate": features.SAMPLE_RATE,
        "frameRate": features.FRAME_RATE,
        "codeHash": TAG,
        "configHash": TAG,
        "dataHash": TAG,
        "commit": "0" * 40,
        "voices": [
            {
                "id": voice,
                "lowestNote": RANGES[voice][0],
                "highestNote": RANGES[voice][1],
                "loudnessDb": {"min": -45.0, "max": -12.0},
                "silenceDb": -80.0,
                "attack": _SHAPE,
                "release": _SHAPE,
                "transitions": {"slurred": _SHAPE, "tongued": {**_SHAPE, "gapSeconds": 0.03}},
            }
            for voice in voices
        ],
    }


def write(folder: Path, config_file: Path = PROFESSIONAL, variant: str = "default") -> Path:
    """
    `folder/<model>/` (`<model>-<variant>/` for another variant) laid out as a deployed release:
    weights, `run.json`, mine a manifest.
    """
    config = settings.load(config_file)
    torch.manual_seed(config.seed)
    release = folder / (config.model if variant == "default" else f"{config.model}-{variant}")
    release.mkdir(parents=True, exist_ok=True)
    weights.save(Voice(config).eval(), release / "model.safetensors")
    tag = TAG if variant == "default" else f"{TAG}-{variant}"
    record = {"releaseTag": tag, "model": config.model, "variant": variant}
    (release / "run.json").write_text(json.dumps(record) + "\n")
    if config.model == "mine":
        manifest = json.dumps(_manifest(config.voices), indent=2)
        (release / "manifest.json").write_text(manifest + "\n")
    return release


if __name__ == "__main__":  # pragma: no cover - a command-line wrapper
    # The professional model's longer variant too, the same size, so a variant renders end to end.
    for config_file, variant in (
        (PROFESSIONAL, "default"),
        (MINE, "default"),
        (PROFESSIONAL, "longer"),
    ):
        print(write(Path(sys.argv[1]), config_file, variant))
