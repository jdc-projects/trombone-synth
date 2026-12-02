"""One training run, from the dataset to a release directory."""

import json
import platform
import time
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import torch

from trombone_model.data import dataset
from trombone_model.data.sources import DATASETS
from trombone_model.synth import config as settings
from trombone_model.synth.config import Config, ModelName, Variant
from trombone_model.training import excerpts, loop, release


@dataclass(frozen=True)
class Options:
    model: ModelName
    data: Path
    out: Path
    smoke: bool = False
    variant: Variant = "default"
    config_file: Path | None = None
    stop_at: float = float("inf")
    price_per_hour: float | None = None
    # When the run was launched (Unix time), so its cost covers setup as well as training.
    launched_at: float | None = None
    commit: str | None = None
    device: str = "auto"


@dataclass(frozen=True)
class Plan:
    config: Config
    summary: dict[str, Any]
    hashes: dict[str, str]
    tag: str


def _hardware() -> str:
    if torch.cuda.is_available():  # pragma: no cover - tests run without a GPU
        return torch.cuda.get_device_name()
    return f"CPU ({platform.machine()})"


def prepared(name: str, data: Path, log: Callable[[str], None]) -> dict[str, Any]:
    """The dataset's summary, building the dataset first if it is not there."""
    summary = data / name / "dataset.json"
    if not summary.exists():
        if name not in DATASETS:
            raise ValueError(f"There is no {name} dataset to build yet")
        log(f"Building the {name} dataset")
        dataset.build(name, DATASETS[name](), data)
    return json.loads(summary.read_text())


def plan(options: Options, log: Callable[[str], None] = print) -> Plan:
    """
    What a run would produce and its tag. A smoke run's settings differ from the file's, so its
    tag says so and can never stand in for the full run.
    """
    file = options.config_file or settings.path(options.model)
    variant = settings.variant_path(options.variant)
    config = settings.load(file, options.smoke, variant)
    if config.model != options.model:
        raise ValueError(f"{file} configures {config.model}, not {options.model}")
    summary = prepared(config.dataset, options.data, log)
    hashes = {
        "codeHash": release.code_hash(),
        "configHash": settings.config_hash(file, variant),
        "dataHash": summary["dataHash"],
    }
    tag = release.release_tag(config.model, *hashes.values(), variant=options.variant)
    tag += "-smoke" if options.smoke else ""
    return Plan(config, summary, hashes, tag)


def run(options: Options, log: Callable[[str], None] = print) -> Path:
    """Trains and writes `<out>/<tag>/release/`, returning that folder."""
    began = time.time()
    on = loop.choose_device(options.device)
    planned = plan(options, log)
    config, summary, hashes, tag = planned.config, planned.summary, planned.hashes, planned.tag
    sha = options.commit or release.commit()
    document = release.manifest(config, summary, hashes, sha)

    folder = options.data / config.dataset
    train_takes = excerpts.load(folder, "train", config.voices)
    validation_takes = excerpts.load(folder, "validation", config.voices)
    work = options.out / tag
    voice, progress = loop.train(
        config,
        loop.Takes(train_takes, validation_takes),
        work / "checkpoint.pt",
        loop.Runtime(options.stop_at, log, on),
    )
    # The latest of each loss: the final validation has no training loss beside it.
    metrics: dict[str, Any] = {
        key: value for record in progress.history for key, value in record.items()
    }
    metrics.pop("step", None)
    metrics |= release.resynthesis(voice, validation_takes)
    seconds = round(time.time() - (options.launched_at or began), 1)
    run_record = {
        "tag": tag,
        "model": config.model,
        "variant": options.variant,
        "smoke": options.smoke,
        # A run stopped by its deadline is kept for listening but is not the finished model.
        "complete": progress.step == config.training.steps,
        "settings": config.to_dict(),
        "hardware": _hardware(),
        "torch": torch.__version__,
        "durationSeconds": seconds,
        "trainingSeconds": round(progress.seconds, 1),
        "costUsd": None
        if options.price_per_hour is None
        else round(options.price_per_hour * seconds / 3600, 4),
        "steps": progress.step,
        "result": progress.stopped,
        "metrics": metrics,
        "history": progress.history,
        **hashes,
        "commit": sha,
        "files": [{"id": item["id"], "split": item["split"]} for item in summary["files"]],
    }
    release_folder = work / "release"
    release.write(release_folder, voice, document, run_record)
    log(f"Release written to {release_folder}")
    return release_folder
