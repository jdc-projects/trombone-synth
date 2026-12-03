"""The studies end to end on untrained stand-in models, a tiny dataset and a recorded tune."""

import json
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from tests import tiny
from tests.data.synth import melody
from trombone_model.data import audio, features
from trombone_model.evaluation import studies
from trombone_model.serving import fixture
from trombone_model.serving.handler import Model, load_models, of_variant

TUNE = melody([(48, 0.3), (None, 0.2), (53, 0.4)], amplitude=0.25)


@pytest.fixture(scope="module")
def models(tmp_path_factory: pytest.TempPathFactory) -> dict[str, Model]:
    folder = tmp_path_factory.mktemp("models")
    mine = folder / "mine.toml"
    mine.write_text(
        tiny.CONFIG.read_text()
        .replace('model = "professional"', 'model = "mine"')
        .replace('voices = ["professional"]', 'voices = ["open", "cup", "harmon"]')
    )
    fixture.write(folder, tiny.CONFIG)
    fixture.write(folder, mine)
    return of_variant(load_models(folder))


def _inputs(folder: Path) -> studies.Inputs:
    """One test tune and one other melody, as the app's script writes them."""
    frames = features.frame_count(len(TUNE))
    index = {
        "melodies": [{"id": "tune", "group": "test"}, {"id": "scale", "group": "generated"}],
        "voices": ["professional", *studies.MINE],
    }
    for melody_id in ("tune", "scale"):
        for voice in index["voices"]:
            performance = {
                "f0Hz": np.linspace(130.0, 175.0, frames).tolist(),
                "loudnessDb": [-30.0] * frames,
                "notesMoved": 1 if voice == "open" else 0,
                "notesClamped": 0,
            }
            (folder / melody_id).mkdir(parents=True, exist_ok=True)
            (folder / melody_id / f"{voice}.json").write_text(json.dumps(performance))
        audio.save(folder / melody_id / "sampled.wav", TUNE)
    (folder / "index.json").write_text(json.dumps(index))
    return studies.Inputs(folder)


def _recordings(folder: Path) -> Path:
    """My recordings: one to set the gain, and the tune in the open voice only."""
    audio.save(folder / "open" / "open_01.flac", TUNE * 2)
    audio.save(folder / "test" / "open_tune.flac", TUNE)
    return folder


def test_resynthesis_covers_each_voice_s_validation_takes_and_my_test_tunes(
    models: dict[str, Model], tmp_path: Path
) -> None:
    tiny.dataset(tmp_path, "professional")
    mine = tiny.dataset(tmp_path, "mine")
    summary: dict[str, Any] = json.loads((mine / "dataset.json").read_text())
    for file in summary["files"]:
        file["voice"] = "cup"
    (mine / "dataset.json").write_text(json.dumps(summary))
    lines: list[str] = []

    rows = studies.resynthesis(models, tmp_path, _recordings(tmp_path / "rec"), lines.append)

    assert [(row["set"], row["voice"], row["takes"]) for row in rows] == [
        ("validation", "professional", 1),
        ("validation", "cup", 1),
        ("test tunes", "open", 1),
    ]
    assert rows[0]["seconds"] == 0.4
    assert rows[0]["spectralDistanceDb"] > 0
    assert set(rows[0]["pitchErrorCents"]) == {"median", "p90"}
    assert lines[0] == "Resynthesis: professional, 1 validation takes"


def test_recording_gain_brings_the_loudest_recording_to_minus_1_db(tmp_path: Path) -> None:
    folder = _recordings(tmp_path / "recordings")
    # Held out, so as loud as it is it never set the dataset's gain.
    audio.save(folder / "test" / "cup_tune.flac", TUNE * 3)

    gain = studies.recording_gain(folder)

    assert gain * np.abs(TUNE * 2).max() == pytest.approx(audio.PEAK, rel=1e-3)


def test_midi_renders_are_compared_with_each_recording_and_kept(
    models: dict[str, Model], tmp_path: Path
) -> None:
    renders = studies.Renders(models, _inputs(tmp_path / "inputs"), tmp_path / "renders")

    rows = studies.midi_against_recordings(renders, _recordings(tmp_path / "rec"), print)

    assert [(row["melody"], row["voice"]) for row in rows] == [("tune", "open")]
    distances = rows[0]["spectralDistanceDb"]
    assert list(distances) == list(studies.SOURCES)
    # The sampled render here is the recording itself.
    assert distances["sampled"] == 0
    assert all(value > 0 for source, value in distances.items() if source != "sampled")
    assert sorted(path.name for path in (tmp_path / "renders" / "tune").iterdir()) == sorted(
        f"{source}.flac" for source in studies.SOURCES
    )


def test_professional_and_open_are_compared_on_every_melody(
    models: dict[str, Model], tmp_path: Path
) -> None:
    renders = studies.Renders(models, _inputs(tmp_path / "inputs"), tmp_path / "renders")

    study = studies.professional_against_open(
        renders, {"professional": -40.0, "open": -40.0}, print
    )

    assert [row["voice"] for row in study["models"]] == ["professional", "open"]
    assert set(study["models"][0]) == {
        "voice",
        "pitchErrorHeldCents",
        "pitchErrorMovingCents",
        "loudnessErrorDb",
    }
    assert [row["melody"] for row in study["melodies"]] == ["tune", "scale"]
    assert study["melodies"][0]["notesMoved"] == {"professional": 0, "open": 1}
    assert study["melodies"][0]["spectralDistanceDb"] > 0


def test_variants_compare_every_trained_variant_of_each_model(tmp_path: Path) -> None:
    folder = tmp_path / "models"
    mine = folder / "mine.toml"
    folder.mkdir()
    mine.write_text(
        tiny.CONFIG.read_text()
        .replace('model = "professional"', 'model = "mine"')
        .replace('voices = ["professional"]', 'voices = ["open", "cup", "harmon"]')
    )
    fixture.write(folder, tiny.CONFIG)
    fixture.write(folder, tiny.CONFIG, "second-seed")
    fixture.write(folder, mine)
    every = load_models(folder)
    tiny.dataset(tmp_path / "data", "professional")
    dataset = tiny.dataset(tmp_path / "data", "mine")
    summary: dict[str, Any] = json.loads((dataset / "dataset.json").read_text())
    for file in summary["files"]:
        file["voice"] = "cup"
    (dataset / "dataset.json").write_text(json.dumps(summary))
    inputs = _inputs(tmp_path / "inputs")
    renders = studies.Renders(of_variant(every), inputs, tmp_path / "renders")
    lines: list[str] = []

    study = studies.variants(
        every, renders, tmp_path / "data", _recordings(tmp_path / "rec"), lines.append
    )

    assert [row["variant"] for row in study["professional"]] == ["default", "second-seed"]
    assert [row["variant"] for row in study["mine"]] == ["default"]
    assert study["professional"][1]["tag"] == "fixture-second-seed"
    assert set(study["professional"][0]) == {
        "variant",
        "tag",
        "validation",
        "midiSpectralDistanceDb",
    }
    assert study["mine"][0]["testTunes"]["takes"] == 1
    assert study["professional"][0]["midiSpectralDistanceDb"] > 0
    # A variant's renders are kept apart from the default's.
    assert (
        tmp_path / "renders" / "variants" / "second-seed" / "tune" / "professional.flac"
    ).exists()
    assert lines[:2] == ["Variants: professional, default", "Variants: professional, second-seed"]
