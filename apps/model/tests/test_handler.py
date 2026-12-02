"""The worker against its contract: requests from the shared schema, audio back."""

import base64
import io
import json
from pathlib import Path
from typing import Any

import numpy as np
import pytest
import soundfile
import torch
from jsonschema import Draft202012Validator

from tests import tiny
from trombone_model.data.features import HOP
from trombone_model.serving import fixture
from trombone_model.serving.handler import device, flac_base64, load_models, make_handler
from trombone_model.training.release import MANIFEST_SCHEMA

FRAMES = 250
VALID: dict[str, Any] = {
    "version": 1,
    "voice": "professional",
    "f0Hz": [220.0] * FRAMES,
    "loudnessDb": [-30.0] * FRAMES,
}


@pytest.fixture(scope="module")
def handle(tmp_path_factory: pytest.TempPathFactory) -> Any:
    folder = tmp_path_factory.mktemp("models")
    fixture.write(folder, tiny.CONFIG)
    fixture.write(folder, tiny.CONFIG, "larger")
    return make_handler(load_models(folder))


INVALID: list[Any] = [
    None,
    {},
    VALID | {"voice": "flute"},
    VALID | {"version": 2},
    VALID | {"variant": "huge"},
    VALID | {"f0Hz": []},
    VALID | {"extra": True},
    VALID | {"loudnessDb": [-30.0, -31.0]},
    VALID | {"f0Hz": [220.0] * 15_001, "loudnessDb": [-30.0] * 15_001},
]


@pytest.mark.parametrize("request_input", INVALID)
def test_rejects_requests_that_break_the_contract(handle: Any, request_input: Any) -> None:
    assert handle({"input": request_input})["error"].startswith("Invalid request")


def test_renders_flac_covering_every_frame(handle: Any) -> None:
    output = handle({"input": VALID})
    assert output["sampleRate"] == 48_000
    assert output["modelVersion"] == fixture.TAG
    audio, rate = soundfile.read(io.BytesIO(base64.b64decode(output["audioFlacBase64"])))
    assert rate == 48_000
    assert len(audio) == FRAMES * HOP
    assert np.isfinite(audio).all()


def test_renders_the_variant_asked_for(handle: Any) -> None:
    assert handle({"input": VALID | {"variant": "larger"}})["modelVersion"] == "fixture-larger"
    assert handle({"input": VALID | {"variant": "default"}})["modelVersion"] == fixture.TAG


def test_says_which_voice_and_variant_has_no_model(handle: Any) -> None:
    assert handle({"input": VALID | {"voice": "harmon"}}) == {
        "error": "No default model is loaded for the harmon voice"
    }
    assert handle({"input": VALID | {"variant": "longer"}}) == {
        "error": "No longer model is loaded for the professional voice"
    }


def test_a_release_from_before_variants_is_the_default(tmp_path: Path) -> None:
    release = fixture.write(tmp_path, tiny.CONFIG)
    (release / "run.json").write_text(json.dumps({"releaseTag": "old", "model": "professional"}))
    assert set(load_models(tmp_path)) == {("professional", "default")}


def test_loads_nothing_from_an_empty_folder(tmp_path: Path) -> None:
    assert load_models(tmp_path) == {}


def test_never_clips_and_otherwise_keeps_the_level() -> None:
    def decoded(audio: np.ndarray[Any, Any]) -> np.ndarray[Any, Any]:
        result, _ = soundfile.read(io.BytesIO(base64.b64decode(flac_base64(audio))))
        return np.asarray(result)

    quiet = np.full(100, 0.25)
    loud = np.full(100, 4.0)
    assert decoded(quiet) == pytest.approx(0.25, abs=1e-4)
    assert np.abs(decoded(loud)).max() <= 1.0


def test_the_real_fixtures_stand_in_for_both_models(tmp_path: Path) -> None:
    assert fixture.write(tmp_path).name == "professional"
    assert fixture.write(tmp_path, fixture.MINE).name == "mine"
    voices = {"professional", "open", "cup", "harmon"}
    assert set(load_models(tmp_path)) == {(voice, "default") for voice in voices}
    assert not (tmp_path / "professional/manifest.json").exists()
    manifest = json.loads((tmp_path / "mine/manifest.json").read_text())
    validator = Draft202012Validator(json.loads(MANIFEST_SCHEMA.read_text()))
    assert list(validator.iter_errors(manifest)) == []
    ranges = {
        voice["id"]: (voice["lowestNote"], voice["highestNote"]) for voice in manifest["voices"]
    }
    assert ranges == fixture.RANGES


def test_renders_on_the_cpu_when_asked_or_without_a_gpu(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(torch.cuda, "is_available", lambda: False)
    monkeypatch.delenv("TROMBONE_DEVICE", raising=False)
    assert device() == torch.device("cpu")
    assert device("cpu") == torch.device("cpu")


def test_prefers_the_gpu_when_there_is_one(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(torch.cuda, "is_available", lambda: True)
    monkeypatch.delenv("TROMBONE_DEVICE", raising=False)
    assert device() == torch.device("cuda")


def test_refuses_to_start_when_told_to_use_a_gpu_it_cannot_see(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(torch.cuda, "is_available", lambda: False)
    monkeypatch.setenv("TROMBONE_DEVICE", "cuda")
    with pytest.raises(RuntimeError, match="no usable GPU"):
        device()
