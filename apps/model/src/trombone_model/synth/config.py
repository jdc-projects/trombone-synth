"""
Versioned settings, one TOML file per model under `apps/model/configs`. A variant changes a few of
them, from `configs/variants/<variant>.toml`; the default variant is the model's file alone.
"""

import hashlib
import tomllib
from dataclasses import asdict, dataclass, fields, replace
from pathlib import Path
from typing import Any, Literal, cast

from trombone_model.paths import MODEL

CONFIGS = MODEL / "configs"

type ModelName = Literal["professional", "mine"]
type Variant = Literal["default", "longer", "larger", "larger-longer", "second-seed"]

# The app offers all but the second seed, which only measures the noise between runs.
VARIANTS: tuple[Variant, ...] = ("default", "longer", "larger", "larger-longer", "second-seed")


@dataclass(frozen=True)
class SynthConfig:
    harmonics: int
    noise_bands: int
    room_seconds: float


@dataclass(frozen=True)
class NetworkConfig:
    hidden: int
    layers: int
    recurrent: int
    voice_embedding: int


@dataclass(frozen=True)
class LossConfig:
    fft_sizes: tuple[int, ...]
    log_magnitude: float
    linear_magnitude: float


@dataclass(frozen=True)
class TrainingConfig:
    steps: int
    batch: int
    excerpt_seconds: float
    learning_rate: float
    final_learning_rate: float
    gradient_clip: float
    checkpoint_every: int
    validate_every: int
    log_every: int


@dataclass(frozen=True)
class Config:
    model: ModelName
    dataset: str
    voices: tuple[str, ...]
    seed: int
    synth: SynthConfig
    network: NetworkConfig
    loss: LossConfig
    training: TrainingConfig

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


_SECTIONS = {
    "synth": SynthConfig,
    "network": NetworkConfig,
    "loss": LossConfig,
    "training": TrainingConfig,
}


def _section[T](kind: type[T], values: dict[str, Any]) -> T:
    names = {field.name for field in fields(kind)}  # type: ignore[arg-type]
    if set(values) != names:
        raise ValueError(f"{kind.__name__} needs exactly {sorted(names)}, got {sorted(values)}")
    return kind(
        **{
            key: tuple(cast(list[Any], value)) if isinstance(value, list) else value
            for key, value in values.items()
        }
    )


def from_dict(values: dict[str, Any]) -> Config:
    top = {key: value for key, value in values.items() if key not in _SECTIONS and key != "smoke"}
    sections = {name: _section(kind, values[name]) for name, kind in _SECTIONS.items()}
    return Config(
        model=top["model"],
        dataset=top["dataset"],
        voices=tuple(top["voices"]),
        seed=top["seed"],
        **sections,  # type: ignore[arg-type]
    )


def path(model: ModelName) -> Path:
    return CONFIGS / f"{model}.toml"


def variant_path(variant: Variant) -> Path | None:
    """The variant's changes, or None for the default, which changes nothing."""
    if variant not in VARIANTS:
        raise ValueError(f"There is no {variant} variant; choose from {', '.join(VARIANTS)}")
    return None if variant == "default" else CONFIGS / "variants" / f"{variant}.toml"


# What a variant may change: the seed, the network's size and training's length.
_CHANGEABLE: dict[str, set[str] | None] = {
    "seed": None,
    "network": {"hidden", "layers", "recurrent"},
    "training": {"steps"},
}


def _overlay(values: dict[str, Any], changes: dict[str, Any], name: str) -> dict[str, Any]:
    merged = dict(values)
    for key, change in changes.items():
        if key not in _CHANGEABLE:
            raise ValueError(f"{name} may not change {key}")
        allowed = _CHANGEABLE[key]
        if allowed is None:
            merged[key] = change
            continue
        if not set(change) <= allowed:
            raise ValueError(f"{name} may change only {sorted(allowed)} in [{key}]")
        merged[key] = {**values[key], **change}
    return merged


def load(file: Path, smoke: bool = False, variant: Path | None = None) -> Config:
    """
    The settings in `file`, changed by the `variant` file if given; a smoke run takes the
    `[smoke]` table over `[training]`, so it stays short whatever the variant.
    """
    values = tomllib.loads(file.read_text())
    if variant is not None:
        values = _overlay(values, tomllib.loads(variant.read_text()), variant.name)
    config = from_dict(values)
    if smoke:
        config = replace(config, training=replace(config.training, **values.get("smoke", {})))
    return config


def config_hash(file: Path, variant: Path | None = None) -> str:
    """Of the model's file, and the variant's after it, so no two variants share a release."""
    digest = hashlib.sha256(file.read_bytes())
    if variant is None:
        # The default variant's hash is the file's alone, as it was before there were variants.
        return digest.hexdigest()
    return hashlib.sha256(f"{digest.hexdigest()}\n".encode() + variant.read_bytes()).hexdigest()
