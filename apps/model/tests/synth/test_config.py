from pathlib import Path

import pytest

from tests import tiny
from trombone_model.synth import config as settings


@pytest.mark.parametrize("model", ["professional", "mine"])
def test_the_real_configs_load(model: settings.ModelName) -> None:
    config = settings.load(settings.path(model))
    assert config.model == model
    assert config.synth.harmonics >= 150
    smoke = settings.load(settings.path(model), smoke=True)
    assert smoke.training.steps < config.training.steps
    assert smoke.synth == config.synth


def test_both_models_share_everything_but_voices_and_data() -> None:
    professional = settings.load(settings.path("professional"))
    mine = settings.load(settings.path("mine"))
    assert len(mine.voices) == 3
    assert (professional.synth, professional.network, professional.loss, professional.training) == (
        mine.synth,
        mine.network,
        mine.loss,
        mine.training,
    )


def test_round_trips_through_a_dictionary() -> None:
    config = tiny.config()
    assert settings.from_dict(config.to_dict()) == config


def test_refuses_unknown_or_missing_settings(tmp_path: Path) -> None:
    text = tiny.CONFIG.read_text().replace("harmonics = 16", "harmonic = 16")
    (tmp_path / "bad.toml").write_text(text)
    with pytest.raises(ValueError, match="SynthConfig needs exactly"):
        settings.load(tmp_path / "bad.toml")


def test_the_hash_follows_the_file(tmp_path: Path) -> None:
    copy = tmp_path / "copy.toml"
    copy.write_text(tiny.CONFIG.read_text())
    assert settings.config_hash(copy) == settings.config_hash(tiny.CONFIG)
    copy.write_text(tiny.CONFIG.read_text() + "\n")
    assert settings.config_hash(copy) != settings.config_hash(tiny.CONFIG)
