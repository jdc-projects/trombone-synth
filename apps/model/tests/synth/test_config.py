import hashlib
from dataclasses import replace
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


@pytest.mark.parametrize("model", ["professional", "mine"])
@pytest.mark.parametrize("variant", settings.VARIANTS)
def test_every_variant_changes_only_size_length_or_seed(
    model: settings.ModelName, variant: settings.Variant
) -> None:
    default = settings.load(settings.path(model))
    config = settings.load(settings.path(model), variant=settings.variant_path(variant))
    assert (config.model, config.voices, config.synth, config.loss) == (
        default.model,
        default.voices,
        default.synth,
        default.loss,
    )
    assert config.training.excerpt_seconds == 1.0
    assert replace(config.training, steps=default.training.steps) == default.training
    assert config.network.voice_embedding == default.network.voice_embedding
    smoke = settings.load(settings.path(model), smoke=True, variant=settings.variant_path(variant))
    assert smoke.training.steps < default.training.steps


def test_the_variants_are_the_grid_and_a_second_seed() -> None:
    def load(variant: settings.Variant) -> settings.Config:
        return settings.load(settings.path("mine"), variant=settings.variant_path(variant))

    default, longer, larger, both, seed = (load(variant) for variant in settings.VARIANTS)
    assert longer.training.steps == both.training.steps == 3 * default.training.steps
    assert larger.network == both.network != default.network
    assert larger.network.hidden == 2 * default.network.hidden
    assert (seed.seed, replace(seed, seed=default.seed)) == (1, default)


def test_refuses_an_unknown_variant() -> None:
    with pytest.raises(ValueError, match="no huge variant"):
        settings.variant_path("huge")  # type: ignore[arg-type]


@pytest.mark.parametrize(
    "changes",
    ["[synth]\nharmonics = 10", "[training]\nexcerpt_seconds = 4.0", 'dataset = "other"'],
)
def test_a_variant_may_not_change_anything_else(tmp_path: Path, changes: str) -> None:
    (tmp_path / "bad.toml").write_text(changes)
    with pytest.raises(ValueError, match=r"bad\.toml may"):
        settings.load(tiny.CONFIG, variant=tmp_path / "bad.toml")


def test_the_default_variant_s_hash_is_the_file_s_alone() -> None:
    file = settings.path("mine")
    assert settings.config_hash(file) == hashlib.sha256(file.read_bytes()).hexdigest()
    hashes = {settings.config_hash(file, settings.variant_path(v)) for v in settings.VARIANTS}
    assert len(hashes) == len(settings.VARIANTS)
