"""Tiny synthetic audio and curves for the data tests."""

import numpy as np
import numpy.typing as npt

from trombone_model.data.features import FEATURES, SAMPLE_RATE, Audio


def tone(hz: float, seconds: float, amplitude: float = 0.5, ramp: float = 0.02) -> Audio:
    """A few harmonics, faded in and out so the edges do not click."""
    time = np.arange(round(seconds * SAMPLE_RATE)) / SAMPLE_RATE
    wave = sum(np.sin(2 * np.pi * hz * k * time) / k for k in (1, 2, 3))
    fade = np.minimum(1, np.minimum(time, time[::-1]) / ramp)
    return amplitude * fade * wave / 1.5


def silence(seconds: float, noise: float = 0.0) -> Audio:
    generator = np.random.default_rng(0)
    return noise * generator.standard_normal(round(seconds * SAMPLE_RATE))


def table(f0: list[float], loudness: list[float], voiced: list[bool]) -> npt.NDArray[np.void]:
    rows = np.zeros(len(f0), dtype=FEATURES)
    rows["f0Hz"], rows["loudnessDb"], rows["voiced"] = f0, loudness, voiced
    return rows


def hz(note: float) -> float:
    return 440 * 2 ** ((note - 69) / 12)
