import json
import re
from dataclasses import replace
from pathlib import Path
from typing import Any

import pytest
import torch

from tests import tiny
from trombone_model.synth.network import Voice
from trombone_model.training import excerpts, release

HASHES = {"codeHash": "c", "configHash": "f", "dataHash": "d"}


def summary(**statistics: Any) -> dict[str, Any]:
    return {"statistics": {"professional": tiny.STATISTICS | statistics}}


def test_the_manifest_meets_its_contract() -> None:
    document = release.manifest(tiny.config(), summary(), HASHES, "a" * 40)
    assert document["voices"][0]["id"] == "professional"
    assert "examples" not in document["voices"][0]
    assert document["sampleRate"] == 48_000
    assert document["frameRate"] == 250


def test_refuses_a_manifest_that_breaks_its_contract() -> None:
    with pytest.raises(ValueError, match="breaks its contract"):
        release.manifest(tiny.config(), summary(), HASHES, "not a commit")


def test_the_code_hash_covers_sources_and_the_lock(tmp_path: Path) -> None:
    (tmp_path / "src/pkg/__pycache__").mkdir(parents=True)
    (tmp_path / "src/pkg/a.py").write_text("a = 1\n")
    (tmp_path / "pyproject.toml").write_text("")
    (tmp_path / "uv.lock").write_text("")
    first = release.code_hash(tmp_path)
    (tmp_path / "src/pkg/__pycache__/a.pyc").write_bytes(b"cache")
    assert release.code_hash(tmp_path) == first
    (tmp_path / "uv.lock").write_text("changed")
    assert release.code_hash(tmp_path) != first


def test_the_tag_names_the_model_and_its_hashes() -> None:
    tag = release.release_tag("professional", "c", "f", "d")
    assert re.fullmatch(r"model-professional-[0-9a-f]{16}", tag)
    assert release.release_tag("professional", "c", "f", "e") != tag


def test_a_variant_s_tag_names_it_after_the_model() -> None:
    tag = release.release_tag("mine", "c", "f", "d", variant="larger-longer")
    assert re.fullmatch(r"model-mine-larger-longer-[0-9a-f]{16}", tag)
    assert tag.endswith(release.release_tag("mine", "c", "f", "d").removeprefix("model-mine"))


def test_the_commit_is_the_checked_out_one() -> None:
    assert re.fullmatch(r"[0-9a-f]{40}", release.commit())


def test_measures_resynthesis_of_the_validation_takes(tmp_path: Path) -> None:
    takes = excerpts.load(tiny.dataset(tmp_path), "validation", ("professional",))
    metrics = release.resynthesis(Voice(tiny.config()).eval(), takes)
    assert set(metrics) == {"pitchErrorCentsMedian", "loudnessErrorDbMedian"}
    assert (metrics["loudnessErrorDbMedian"] or 0) > 0


def test_has_no_pitch_error_for_a_silent_render(tmp_path: Path) -> None:
    takes = excerpts.load(tiny.dataset(tmp_path), "validation", ("professional",))
    voice = Voice(tiny.config()).eval()
    with torch.no_grad():
        voice.decoder.controls.bias.fill_(-30.0)
        voice.decoder.controls.weight.zero_()
    assert release.resynthesis(voice, takes)["pitchErrorCentsMedian"] is None


@pytest.mark.parametrize(
    ("statistics", "message"),
    [
        ({"highestNote": 50}, "at least an octave"),
        ({"silenceDb": -40.0}, "below the loudness range"),
        ({"loudnessDb": {"min": -8.0, "max": -8.0}}, "must not be empty"),
    ],
)
def test_checks_the_rules_json_schema_cannot_carry(
    statistics: dict[str, Any], message: str
) -> None:
    with pytest.raises(ValueError, match=message):
        release.manifest(tiny.config(), summary(**statistics), HASHES, "a" * 40)


def test_describes_every_voice_of_a_model_from_its_own_statistics() -> None:
    config = replace(tiny.config(), voices=("open", "cup"))
    measured = {
        "open": tiny.STATISTICS,
        "cup": tiny.STATISTICS | {"lowestNote": 43, "highestNote": 65},
    }
    document = release.manifest(config, {"statistics": measured}, HASHES, "a" * 40)
    voices = [
        (voice["id"], voice["lowestNote"], voice["highestNote"]) for voice in document["voices"]
    ]
    assert voices == [("open", 40, 76), ("cup", 43, 65)]


def test_refuses_a_voice_without_statistics() -> None:
    config = replace(tiny.config(), voices=("open", "cup"))
    with pytest.raises(ValueError, match="no statistics for open, cup"):
        release.manifest(config, summary(), HASHES, "a" * 40)


def test_never_writes_json_that_others_cannot_parse(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="Out of range float"):
        release.write(tmp_path, Voice(tiny.config()), {}, {"loss": float("nan")})


def test_writes_the_three_assets(tmp_path: Path) -> None:
    release.write(tmp_path / "out", Voice(tiny.config()), {"m": 1}, {"r": 2})
    assert sorted(path.name for path in (tmp_path / "out").iterdir()) == [
        "manifest.json",
        "model.safetensors",
        "run.json",
    ]
    assert json.loads((tmp_path / "out/run.json").read_text()) == {"r": 2}
