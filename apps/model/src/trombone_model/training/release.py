"""A model release directory: weights, the manifest consumers read and the run record."""

import hashlib
import json
import subprocess
from pathlib import Path
from typing import Any

import numpy as np
from jsonschema import Draft202012Validator

from trombone_model.data import features
from trombone_model.data.dataset import REPOSITORY
from trombone_model.synth import weights
from trombone_model.synth.config import Config
from trombone_model.synth.network import Voice
from trombone_model.training.excerpts import Take

MODEL = REPOSITORY / "apps/model"
MANIFEST_SCHEMA = REPOSITORY / "packages/contracts/generated/manifest.schema.json"


def code_hash(root: Path = MODEL) -> str:
    """The Python sources and the locked environment, by path and content."""
    files = sorted(
        path
        for path in [*(root / "src").rglob("*.py"), root / "pyproject.toml", root / "uv.lock"]
        if "__pycache__" not in path.parts
    )
    digest = hashlib.sha256()
    for path in files:
        digest.update(f"{path.relative_to(root).as_posix()}\n".encode())
        digest.update(hashlib.sha256(path.read_bytes()).digest())
    return digest.hexdigest()


def release_tag(model: str, code: str, config: str, data: str) -> str:
    combined = hashlib.sha256(f"{code}\n{config}\n{data}".encode()).hexdigest()
    return f"model-{model}-{combined[:16]}"


def commit() -> str:
    return subprocess.run(
        ["git", "rev-parse", "HEAD"], cwd=REPOSITORY, check=True, capture_output=True, text=True
    ).stdout.strip()


def manifest(
    config: Config, dataset: dict[str, Any], hashes: dict[str, str], sha: str
) -> dict[str, Any]:
    measured = {key: value for key, value in dataset["statistics"].items() if key != "examples"}
    document: dict[str, Any] = {
        "schemaVersion": 1,
        "model": config.model,
        "sampleRate": features.SAMPLE_RATE,
        "frameRate": features.FRAME_RATE,
        **hashes,
        "commit": sha,
        # One voice's statistics per dataset until Model A measures each voice separately.
        "voices": [{"id": voice, **measured} for voice in config.voices],
    }
    validator = Draft202012Validator(json.loads(MANIFEST_SCHEMA.read_text()))
    errors = [error.message for error in validator.iter_errors(document)]
    if errors:
        raise ValueError(f"The manifest breaks its contract: {errors[0]}")
    return document


def _cents(made: np.ndarray[Any, Any], wanted: np.ndarray[Any, Any]) -> np.ndarray[Any, Any]:
    return 1200 * np.abs(np.log2(made / wanted))


def resynthesis(voice: Voice, takes: list[Take]) -> dict[str, float]:
    """
    How closely the validation takes come back when the model renders their own curves: pitch in
    cents and loudness in dB, over the frames both the original and the render are voiced.
    """
    cents: list[np.ndarray[Any, Any]] = []
    decibels: list[np.ndarray[Any, Any]] = []
    for take in takes:
        voice_id = voice.config.voices[take.voice]
        rendered = weights.render(
            voice, voice_id, take.f0_hz.astype(np.float64), take.loudness_db.astype(np.float64)
        )
        table = features.extract(rendered[: len(take.audio)])
        original = features.extract(take.audio.astype(np.float64))
        both = table["voiced"] & original["voiced"]
        cents.append(_cents(table["f0Hz"][both], original["f0Hz"][both]))
        decibels.append(np.abs(table["loudnessDb"] - original["loudnessDb"])[original["voiced"]])
    pitch, loudness = np.concatenate(cents), np.concatenate(decibels)
    return {
        "pitchErrorCentsMedian": round(float(np.median(pitch)), 2) if pitch.size else float("nan"),
        "loudnessErrorDbMedian": round(float(np.median(loudness)), 2)
        if loudness.size
        else float("nan"),
    }


def write(
    folder: Path,
    voice: Voice,
    manifest_document: dict[str, Any],
    run: dict[str, Any],
) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    weights.save(voice, folder / "model.safetensors")
    (folder / "manifest.json").write_text(json.dumps(manifest_document, indent=2) + "\n")
    (folder / "run.json").write_text(json.dumps(run, indent=2) + "\n")
