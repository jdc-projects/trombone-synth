"""A tiny configuration and dataset, so training can be tested on the CPU in seconds."""

import json
from dataclasses import replace
from pathlib import Path
from typing import Any

import numpy as np

from trombone_model.data import audio, features, splits
from trombone_model.synth import config as settings
from trombone_model.synth.config import Config

CONFIG = Path(__file__).parent / "tiny.toml"


def config(**training: Any) -> Config:
    loaded = settings.load(CONFIG)
    return replace(loaded, training=replace(loaded.training, **training))


def tone(hz: float, seconds: float) -> np.ndarray[Any, Any]:
    time = np.arange(round(seconds * features.SAMPLE_RATE)) / features.SAMPLE_RATE
    fade = np.minimum(1, np.minimum(time, time[::-1]) / 0.02)
    return 0.3 * fade * sum(np.sin(2 * np.pi * hz * k * time) / k for k in (1, 2, 3))


STATISTICS: dict[str, Any] = {
    "lowestNote": 40,
    "highestNote": 76,
    "loudnessDb": {"min": -48.0, "max": -8.0},
    "silenceDb": -100.0,
    "attack": {"seconds": 0.06, "progress": [0.0, 0.5, 1.0]},
    "release": {"seconds": 0.3, "progress": [0.0, 0.5, 1.0]},
    "transitions": {
        "slurred": {"seconds": 0.02, "progress": [0.0, 1.0]},
        "tongued": {"seconds": 0.05, "progress": [0.0, 1.0], "gapSeconds": 0.06},
    },
    "examples": {"attack": 3},
}


def dataset(data: Path, name: str = "tiny") -> Path:
    """Two notes to train on and one to validate, laid out as `npm run data` builds them."""
    folder = data / name
    files: list[dict[str, Any]] = []
    for id_, hz, seconds, split in [
        ("a/220", 220.0, 0.6, "train"),
        ("a/330", 330.0, 0.5, "train"),
        ("b/262", 262.0, 0.4, "validation"),
    ]:
        sound = tone(hz, seconds)
        audio.save(folder / "audio" / f"{id_}.flac", sound)
        (folder / "features" / id_).parent.mkdir(parents=True, exist_ok=True)
        np.save(
            folder / "features" / f"{id_}.npy",
            features.extract(audio.load(folder / "audio" / f"{id_}.flac")),
        )
        files.append({"id": id_, "memberSha256": "0" * 64, "split": split})
    summary = {
        "dataset": name,
        "dataHash": splits.data_hash(
            (file["id"], file["memberSha256"], file["split"]) for file in files
        ),
        "statistics": {"professional": STATISTICS},
        "files": files,
    }
    (folder / "dataset.json").write_text(json.dumps(summary))
    return folder
