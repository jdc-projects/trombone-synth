"""The worker against its contract: requests from the shared schema, audio back."""

import base64
import io
from pathlib import Path
from typing import Any

import numpy as np
import pytest
import soundfile

from tests import tiny
from trombone_model.data.features import HOP
from trombone_model.serving import fixture
from trombone_model.serving.handler import flac_base64, load_models, make_handler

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
    return make_handler(load_models(folder))


INVALID: list[Any] = [
    None,
    {},
    VALID | {"voice": "flute"},
    VALID | {"version": 2},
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


def test_says_which_voice_has_no_model(handle: Any) -> None:
    assert handle({"input": VALID | {"voice": "harmon"}}) == {
        "error": "No model is loaded for the harmon voice"
    }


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


def test_the_real_fixture_is_the_professional_model(tmp_path: Path) -> None:
    release = fixture.write(tmp_path)
    assert release.name == "professional"
    assert set(load_models(tmp_path)) == {"professional"}
