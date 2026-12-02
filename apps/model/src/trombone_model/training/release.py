"""A model release directory: weights, the manifest consumers read and the run record."""

import hashlib
import json
import subprocess
from pathlib import Path
from typing import Any

import numpy as np
from jsonschema import Draft202012Validator

from trombone_model.data import features
from trombone_model.data.statistics import SEMITONES_PER_OCTAVE
from trombone_model.paths import CONTRACTS, MODEL, REPOSITORY
from trombone_model.synth import weights
from trombone_model.synth.config import Config
from trombone_model.synth.network import Voice
from trombone_model.training.excerpts import Take

MANIFEST_SCHEMA = CONTRACTS / "manifest.schema.json"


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


def release_tag(model: str, code: str, config: str, data: str, variant: str = "default") -> str:
    """`model-<model>-<hash>`, with the variant after the model unless it is the default."""
    combined = hashlib.sha256(f"{code}\n{config}\n{data}".encode()).hexdigest()
    named = model if variant == "default" else f"{model}-{variant}"
    return f"model-{named}-{combined[:16]}"


def commit() -> str:
    # A fixed command, with git from PATH on the pod and on a developer's machine alike.
    return subprocess.run(
        ["git", "rev-parse", "HEAD"],  # noqa: S607
        cwd=REPOSITORY,
        check=True,
        capture_output=True,
        text=True,
    ).stdout.strip()


def _refinements(voice: dict[str, Any]) -> str | None:
    """The contract's rules that JSON Schema cannot carry (`voiceManifestSchema` refinements)."""
    if voice["highestNote"] - voice["lowestNote"] < SEMITONES_PER_OCTAVE:
        return "the range must span at least an octave"
    loudness = voice["loudnessDb"]
    if not voice["silenceDb"] < loudness["min"] < loudness["max"]:
        return "silence must be below the loudness range, which must not be empty"
    return None


def manifest(
    config: Config, dataset: dict[str, Any], hashes: dict[str, str], sha: str
) -> dict[str, Any]:
    measured: dict[str, Any] = dataset["statistics"]
    missing = [voice for voice in config.voices if voice not in measured]
    if missing:
        raise ValueError(f"The dataset has no statistics for {', '.join(missing)}")
    document: dict[str, Any] = {
        "schemaVersion": 1,
        "model": config.model,
        "sampleRate": features.SAMPLE_RATE,
        "frameRate": features.FRAME_RATE,
        **hashes,
        "commit": sha,
        "voices": [
            {
                "id": voice,
                **{key: value for key, value in measured[voice].items() if key != "examples"},
            }
            for voice in config.voices
        ],
    }
    validator = Draft202012Validator(json.loads(MANIFEST_SCHEMA.read_text()))
    errors = [error.message for error in validator.iter_errors(document)]
    errors += [error for voice in document["voices"] if (error := _refinements(voice))]
    if errors:
        raise ValueError(f"The manifest breaks its contract: {errors[0]}")
    return document


# A render quieter than this has no pitch worth comparing, whatever the tracker says.
AUDIBLE_DB = -80.0


def _median(values: list[np.ndarray[Any, Any]]) -> float | None:
    joined = np.concatenate(values)
    return round(float(np.median(joined)), 2) if joined.size else None


def resynthesis(voice: Voice, takes: list[Take]) -> dict[str, float | None]:
    """
    How closely the validation takes come back when the model renders their own curves: pitch in
    cents where both are voiced and the render audible, and loudness in dB where the original is
    voiced. None when no frame qualifies.
    """
    cents: list[np.ndarray[Any, Any]] = []
    decibels: list[np.ndarray[Any, Any]] = []
    for take in takes:
        voice_id = voice.config.voices[take.voice]
        f0, loudness = take.f0_hz.astype(np.float64), take.loudness_db.astype(np.float64)
        rendered = features.extract(
            weights.render(voice, voice_id, f0, loudness)[: len(take.audio)]
        )
        frames = min(len(rendered), len(take.voiced))
        made, voiced = rendered[:frames], take.voiced[:frames]
        both = voiced & made["voiced"] & (made["loudnessDb"] > AUDIBLE_DB)
        cents.append(1200 * np.abs(np.log2(made["f0Hz"][both] / f0[:frames][both])))
        decibels.append(np.abs(made["loudnessDb"] - loudness[:frames])[voiced])
    return {
        "pitchErrorCentsMedian": _median(cents),
        "loudnessErrorDbMedian": _median(decibels),
    }


def write(
    folder: Path,
    voice: Voice,
    manifest_document: dict[str, Any],
    run: dict[str, Any],
) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    weights.save(voice, folder / "model.safetensors")
    for name, document in (("manifest.json", manifest_document), ("run.json", run)):
        (folder / name).write_text(json.dumps(document, indent=2, allow_nan=False) + "\n")
