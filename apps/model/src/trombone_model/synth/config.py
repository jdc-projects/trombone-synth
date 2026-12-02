"""Versioned settings, one TOML file per model under `apps/model/configs`."""

import hashlib
import tomllib
from dataclasses import asdict, dataclass, fields, replace
from pathlib import Path
from typing import Any, Literal, cast

from trombone_model.paths import MODEL

CONFIGS = MODEL / "configs"

type ModelName = Literal["professional", "mine"]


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


def load(file: Path, smoke: bool = False) -> Config:
    """The settings in `file`; a smoke run takes the `[smoke]` table over `[training]`."""
    values = tomllib.loads(file.read_text())
    config = from_dict(values)
    if smoke:
        config = replace(config, training=replace(config.training, **values.get("smoke", {})))
    return config


def config_hash(file: Path) -> str:
    return hashlib.sha256(file.read_bytes()).hexdigest()
