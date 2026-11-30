"""Preparing audio: one channel at 48 kHz, cut into notes or trimmed of silence."""

from pathlib import Path
from typing import Any

import librosa
import numpy as np
import numpy.typing as npt
import soundfile as sf

from trombone_model.data.features import SAMPLE_RATE, Audio

LEVEL_HOP = SAMPLE_RATE // 100
# Short enough not to split a note at a breath, long enough to keep a decaying tail.
SHORTEST_GAP = 25
SHORTEST_NOTE = 50
PADDING = SAMPLE_RATE // 20
PEAK = 10 ** (-1 / 20)


class PreparationError(Exception):
    pass


def load(path: Path) -> Audio:
    """The file as one channel at 48 kHz."""
    data: Any
    data, rate = sf.read(path, dtype="float64", always_2d=True)
    mono: Audio = np.asarray(data, dtype=np.float64).mean(axis=1)
    if rate == SAMPLE_RATE:
        return mono
    return np.asarray(librosa.resample(mono, orig_sr=rate, target_sr=SAMPLE_RATE))


def duration(path: Path) -> float:
    return float(sf.info(str(path)).duration)


def save(path: Path, audio: Audio) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    sf.write(path, audio, SAMPLE_RATE, subtype="PCM_24", format="FLAC")


def _levels(audio: Audio) -> npt.NDArray[np.float64]:
    # An offset would read as sound throughout.
    centred = audio - audio.mean()
    rms: Any = librosa.feature.rms(y=centred, frame_length=4 * LEVEL_HOP, hop_length=LEVEL_HOP)
    with np.errstate(divide="ignore"):
        return 20 * np.log10(np.asarray(rms, dtype=np.float64)[0])


def _runs(sounding: npt.NDArray[np.bool_]) -> list[tuple[int, int]]:
    """Runs of sounding frames, joined across short gaps, without blips."""
    edges = np.flatnonzero(np.diff(np.concatenate([[0], sounding.astype(np.int8), [0]])))
    runs: list[tuple[int, int]] = []
    for start, end in zip(edges[::2].tolist(), edges[1::2].tolist(), strict=True):
        if runs and start - runs[-1][1] < SHORTEST_GAP:
            runs[-1] = (runs[-1][0], end)
        else:
            runs.append((start, end))
    return [(start, end) for start, end in runs if end - start >= SHORTEST_NOTE]


def _span(audio: Audio, start: int, end: int) -> tuple[int, int]:
    return max(start * LEVEL_HOP - PADDING, 0), min(end * LEVEL_HOP + PADDING, len(audio))


def find_notes(audio: Audio, count: int) -> list[tuple[int, int]]:
    """
    Sample spans of the notes in a file known to hold `count` of them. Noise floors differ from
    file to file, so the threshold is the lowest below the peak that separates exactly that many.
    """
    levels = _levels(audio)
    peak = levels.max()
    for drop in range(80, 9, -1):
        runs = _runs(levels > peak - drop)
        if len(runs) == count:
            return [_span(audio, start, end) for start, end in runs]
    raise PreparationError(f"Could not separate the {count} notes")


def trim(audio: Audio) -> Audio:
    """The file without the silence before and after it."""
    if not audio.any():
        raise PreparationError("The file is silent")
    levels = _levels(audio)
    sounding = np.flatnonzero(levels > levels.max() - 60)
    start, end = _span(audio, int(sounding[0]), int(sounding[-1]) + 1)
    return audio[start:end]


def normalise(takes: list[Audio]) -> list[Audio]:
    """One gain for a whole source, so its dynamics survive, bringing its loudest peak to -1 dB."""
    peak = max(float(np.abs(take).max()) for take in takes)
    return [take * (PEAK / peak) for take in takes]
