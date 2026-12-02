"""
The inference worker: curves in, audio out (docs/specs/architecture/inference.md). Requests are
validated against the contract shared with the API; the models are baked into the image.
"""

import base64
import io
import json
import os
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
import soundfile
import torch
from jsonschema import Draft202012Validator

from trombone_model.data.features import SAMPLE_RATE, Audio
from trombone_model.paths import CONTRACTS
from trombone_model.synth import weights
from trombone_model.synth.network import Voice

SCHEMA_PATH = CONTRACTS / "inference-request.schema.json"
MODELS = Path(os.environ.get("TROMBONE_MODELS", "/models"))

type Job = dict[str, Any]
type Handler = Callable[[Job], dict[str, Any]]


def load_validator(path: Path = SCHEMA_PATH) -> Draft202012Validator:
    return Draft202012Validator(json.loads(path.read_text()))


@dataclass(frozen=True)
class Model:
    voice: Voice
    # The release the weights came from, reported with every render.
    tag: str


def device(requested: str | None = None) -> torch.device:
    """
    Where the models render: `TROMBONE_DEVICE`, else the GPU when there is one. The endpoint asks
    for `cuda`, so a worker placed without a usable GPU refuses to start rather than render slowly.
    """
    requested = requested or os.environ.get("TROMBONE_DEVICE")
    if requested == "cuda" and not torch.cuda.is_available():
        raise RuntimeError("TROMBONE_DEVICE is cuda, but PyTorch sees no usable GPU.")
    return torch.device(requested or ("cuda" if torch.cuda.is_available() else "cpu"))


# A voice and a variant of its model.
type Key = tuple[str, str]


def load_models(folder: Path = MODELS, on: torch.device | None = None) -> dict[Key, Model]:
    """
    Each voice's model in each variant, from one folder per model release: its weights and its
    `run.json`, which names the variant (a release from before variants is the default).
    """
    target = on or device()
    models: dict[Key, Model] = {}
    releases = sorted(path for path in folder.glob("*") if (path / "model.safetensors").exists())
    for release in releases:
        record = json.loads((release / "run.json").read_text())
        voice = weights.load_voice(release / "model.safetensors").to(target)
        model = Model(voice, record["releaseTag"])
        variant = record.get("variant", "default")
        models |= {(id_, variant): model for id_ in model.voice.config.voices}
    return models


def of_variant(models: dict[Key, Model], variant: str = "default") -> dict[str, Model]:
    """One variant's model for each voice that has it."""
    return {voice: model for (voice, kind), model in models.items() if kind == variant}


def flac_base64(audio: Audio) -> str:
    """16-bit FLAC: a 60 s melody stays a few megabytes, within Runpod's payload limits."""
    buffer = io.BytesIO()
    peak = float(np.max(np.abs(audio))) if audio.size else 0.0
    # The model's level is kept unless it would clip.
    soundfile.write(buffer, audio / max(1.0, peak), SAMPLE_RATE, format="FLAC", subtype="PCM_16")
    return base64.b64encode(buffer.getvalue()).decode("ascii")


def make_handler(
    models: dict[Key, Model], validator: Draft202012Validator | None = None
) -> Handler:
    check = validator or load_validator()

    def handle(job: Job) -> dict[str, Any]:
        request: Any = job.get("input")
        errors = [error.message for error in check.iter_errors(request)]
        if errors:
            return {"error": f"Invalid request: {errors[0]}"}
        if len(request["f0Hz"]) != len(request["loudnessDb"]):
            return {"error": "Invalid request: f0Hz and loudnessDb must be the same length"}
        variant = request.get("variant", "default")
        model = models.get((request["voice"], variant))
        if model is None:
            return {"error": f"No {variant} model is loaded for the {request['voice']} voice"}
        audio = weights.render(
            model.voice,
            request["voice"],
            np.asarray(request["f0Hz"], dtype=np.float64),
            np.asarray(request["loudnessDb"], dtype=np.float64),
        )
        return {
            "audioFlacBase64": flac_base64(audio),
            "sampleRate": SAMPLE_RATE,
            "modelVersion": model.tag,
        }

    return handle
