import json
import time
from dataclasses import replace
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from tests import tiny
from trombone_model.synth import weights
from trombone_model.synth.config import VARIANTS
from trombone_model.training import run
from trombone_model.training.run import Options


def options(tmp_path: Path, **changes: Any) -> Options:
    return replace(
        Options(
            model="professional",
            data=tmp_path / "data",
            out=tmp_path / "runs",
            config_file=tiny.CONFIG,
            commit="b" * 40,
        ),
        **changes,
    )


def test_a_run_produces_a_release_directory(tmp_path: Path) -> None:
    tiny.dataset(tmp_path / "data")
    folder = run.run(options(tmp_path, price_per_hour=0.36), log=lambda _: None)
    assert folder.parent.name.startswith("model-professional-")
    manifest = json.loads((folder / "manifest.json").read_text())
    record = json.loads((folder / "run.json").read_text())
    assert manifest["commit"] == record["commit"] == "b" * 40
    assert record["tag"] == folder.parent.name
    assert record["steps"] == 4
    assert record["variant"] == "default"
    assert record["result"] == "finished"
    assert not record["smoke"]
    assert record["costUsd"] == pytest.approx(0.36 * record["durationSeconds"] / 3600, abs=1e-4)
    assert {"trainLoss", "validationLoss", "pitchErrorCentsMedian"} <= set(record["metrics"])
    assert [file["split"] for file in record["files"]] == ["train", "train", "validation"]
    voice = weights.load_voice(folder / "model.safetensors")
    audio = weights.render(voice, "professional", np.full(10, 220.0), np.full(10, -30.0))
    assert np.isfinite(audio).all()


def test_a_smoke_run_uses_its_own_steps_and_folder(tmp_path: Path) -> None:
    tiny.dataset(tmp_path / "data")
    folder = run.run(options(tmp_path, smoke=True), log=lambda _: None)
    record = json.loads((folder / "run.json").read_text())
    assert record["smoke"]
    assert record["steps"] == 2
    assert record["costUsd"] is None
    assert folder.parent.name == record["tag"]
    assert record["tag"].endswith("-smoke")
    assert record["complete"]
    assert run.plan(options(tmp_path, smoke=True)).tag == record["tag"]
    assert run.plan(options(tmp_path)).tag == record["tag"].removesuffix("-smoke")


def test_no_two_variants_share_a_release(tmp_path: Path) -> None:
    tiny.dataset(tmp_path / "data")
    tags = {
        variant: run.plan(options(tmp_path, variant=variant), log=lambda _: None).tag
        for variant in VARIANTS
    }
    assert len(set(tags.values())) == len(VARIANTS)
    assert tags["default"].startswith("model-professional-")
    assert tags["larger"].startswith("model-professional-larger-")
    assert (
        run.plan(options(tmp_path, variant="larger"), log=lambda _: None).config.network.hidden
        == 1024
    )


def test_costs_the_whole_run_from_its_launch(tmp_path: Path) -> None:
    tiny.dataset(tmp_path / "data")
    launched = time.time() - 3600
    folder = run.run(
        options(tmp_path, price_per_hour=0.5, launched_at=launched), log=lambda _: None
    )
    record = json.loads((folder / "run.json").read_text())
    assert record["durationSeconds"] >= 3600
    assert record["costUsd"] >= 0.5


def test_a_run_stopped_by_its_deadline_is_not_complete(tmp_path: Path) -> None:
    tiny.dataset(tmp_path / "data")
    folder = run.run(options(tmp_path, stop_at=time.time()), log=lambda _: None)
    record = json.loads((folder / "run.json").read_text())
    assert not record["complete"]
    assert record["result"].startswith("deadline")


def test_builds_the_dataset_when_it_is_missing(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    built: list[str] = []

    def build(name: str, _sources: object, data: Path) -> None:
        built.append(name)
        tiny.dataset(data, name)

    monkeypatch.setattr(run.dataset, "build", build)
    monkeypatch.setitem(run.DATASETS, "tiny", lambda: ())
    run.prepared("tiny", tmp_path, lambda _: None)
    run.prepared("tiny", tmp_path, lambda _: None)
    assert built == ["tiny"]


def test_refuses_a_dataset_that_cannot_be_built_yet(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="no nobody dataset"):
        run.prepared("nobody", tmp_path, lambda _: None)


def test_refuses_a_config_for_another_model(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="configures professional, not mine"):
        run.run(options(tmp_path, model="mine"), log=lambda _: None)
