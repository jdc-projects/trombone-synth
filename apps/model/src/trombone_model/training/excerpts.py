"""Short aligned excerpts of audio and curves from a built dataset, for training and validation."""

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np
import numpy.typing as npt
import torch
from torch import Tensor

from trombone_model.data import audio
from trombone_model.data.features import FLOOR_DB, FRAME_RATE, HOP

type Floats = npt.NDArray[np.float32]


@dataclass(frozen=True)
class Take:
    id: str
    voice: int
    audio: Floats
    f0_hz: Floats
    loudness_db: Floats
    voiced: npt.NDArray[np.bool_]


@dataclass(frozen=True)
class Batch:
    audio: Tensor
    f0_hz: Tensor
    loudness_db: Tensor
    voice: Tensor

    def to(self, device: torch.device) -> "Batch":
        return Batch(
            *(
                tensor.to(device)
                for tensor in (self.audio, self.f0_hz, self.loudness_db, self.voice)
            )
        )


def frames(seconds: float) -> int:
    return round(seconds * FRAME_RATE) + 1


def load(folder: Path, split: str, voices: tuple[str, ...]) -> list[Take]:
    """Every file of one split, whole and in memory: the datasets are minutes long."""
    summary: dict[str, Any] = json.loads((folder / "dataset.json").read_text())
    takes: list[Take] = []
    for file in summary["files"]:
        if file["split"] != split:
            continue
        # A dataset of one voice does not name it on every file.
        if "voice" not in file and len(voices) != 1:
            raise ValueError(f"{file['id']} has no voice, but the model has {len(voices)}")
        table = np.load(folder / "features" / f"{file['id']}.npy")
        takes.append(
            Take(
                file["id"],
                voices.index(file.get("voice", voices[0])),
                audio.load(folder / "audio" / f"{file['id']}.flac").astype(np.float32),
                table["f0Hz"].astype(np.float32),
                table["loudnessDb"].astype(np.float32),
                table["voiced"],
            )
        )
    return takes


def _window(take: Take, start: int, count: int) -> tuple[Floats, Floats, Floats]:
    """`count` frames from `start` and their audio, padded with silence past the end."""
    short = max(0, start + count - len(take.f0_hz))
    f0 = np.concatenate([take.f0_hz[start : start + count], np.repeat(take.f0_hz[-1:], short)])
    loudness = np.concatenate(
        [take.loudness_db[start : start + count], np.full(short, FLOOR_DB, np.float32)]
    )
    length = HOP * (count - 1)
    sound = take.audio[HOP * start : HOP * start + length]
    return np.pad(sound, (0, length - len(sound))), f0, loudness


def _batch(windows: list[tuple[Floats, Floats, Floats]], voices: list[int]) -> Batch:
    sound, f0, loudness = (
        torch.from_numpy(np.stack(column)) for column in zip(*windows, strict=True)
    )
    return Batch(sound, f0, loudness, torch.tensor(voices))


def sample(takes: list[Take], count: int, size: int, generator: np.random.Generator) -> Batch:
    """`size` excerpts of `count` frames, each frame of the data equally likely to be in one."""
    lengths = np.array([max(1, len(take.f0_hz) - count + 1) for take in takes], dtype=np.float64)
    chosen = [
        int(index) for index in generator.choice(len(takes), size=size, p=lengths / lengths.sum())
    ]
    starts = [int(generator.integers(int(lengths[index]))) for index in chosen]
    return _batch(
        [_window(takes[index], start, count) for index, start in zip(chosen, starts, strict=True)],
        [takes[index].voice for index in chosen],
    )


def tile(takes: list[Take], count: int, size: int) -> list[Batch]:
    """Every take cut into consecutive excerpts, the same every time, for validation."""
    windows = [
        (take, start)
        for take in takes
        for start in range(0, max(1, len(take.f0_hz) - 1), count - 1)
    ]
    return [
        _batch(
            [_window(take, start, count) for take, start in windows[first : first + size]],
            [take.voice for take, _ in windows[first : first + size]],
        )
        for first in range(0, len(windows), size)
    ]
