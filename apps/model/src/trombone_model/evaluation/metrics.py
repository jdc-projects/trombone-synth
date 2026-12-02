"""The evaluation's metrics, defined once here and stated with the results."""

from typing import Any

import librosa
import numpy as np
import numpy.typing as npt

from trombone_model.data import features
from trombone_model.data.features import SAMPLE_RATE, Audio, Curve, Mask

type Spectrogram = npt.NDArray[np.float64]
type Pairs = npt.NDArray[np.int64]

# A log-mel spectrogram, 100 frames a second: fine enough for note changes, coarse enough to align.
MEL_HOP = SAMPLE_RATE // 100
MEL_BANDS = 128
N_FFT = 2048
# Bands quieter than this are counted as this, so noise far below the music is ignored.
MEL_FLOOR_DB = -100.0
# A frame counts when one of the two being compared has a band within this of the loudest frame.
AUDIBLE_RANGE_DB = 60.0
# Levels differ for reasons that are not the sound (gain, distance): each signal is first scaled
# so the frames that are loud for it reach the same level.
REFERENCE_DB = -20.0
LOUD_PERCENTILE = 95
CHROMA_FLOOR = 1e-3
# A render quieter than this has no pitch worth comparing, whatever the tracker says.
AUDIBLE_DB = -80.0
# A requested pitch moving more than this from one frame to the next is a slide or a change.
MOVING_CENTS_PER_FRAME = 1.0


def level_matched(audio: Audio) -> Audio:
    """The audio scaled so its loud frames, by A-weighted loudness, sit at `REFERENCE_DB`."""
    loudness = features.loudness_db(audio)
    if loudness.max() <= features.FLOOR_DB:
        return audio
    loud = float(np.percentile(loudness, LOUD_PERCENTILE))
    return audio * 10 ** ((REFERENCE_DB - loud) / 20)


def log_mel(audio: Audio) -> Spectrogram:
    """Mel bands by frame, in dB."""
    # Lines marked `no mutate` state settings that equal librosa's defaults, or a cast to the type
    # the value already has: mutating them changes nothing, so no test could tell.
    power: Any = librosa.feature.melspectrogram(
        y=audio,
        sr=SAMPLE_RATE,
        n_fft=N_FFT,  # pragma: no mutate
        hop_length=MEL_HOP,
        n_mels=MEL_BANDS,  # pragma: no mutate
        power=2.0,  # pragma: no mutate
    )
    squared = np.asarray(power, dtype=np.float64)  # pragma: no mutate
    with np.errstate(divide="ignore"):
        decibels = 10 * np.log10(squared)
    return np.maximum(decibels, MEL_FLOOR_DB)


def in_step(first: Spectrogram, second: Spectrogram) -> Pairs:
    """Frame pairs for two signals that keep the same time, up to the shorter."""
    frames = np.arange(min(first.shape[1], second.shape[1]), dtype=np.int64)  # pragma: no mutate
    return np.stack([frames, frames], axis=1)


def aligned(first: Audio, second: Audio) -> Pairs:
    """
    Frame pairs matched by dynamic time warping on chroma, so a performance at another speed is
    compared note with note. Chroma follows pitch class and not timbre, so warping cannot hide a
    difference in sound by pairing whichever frames sound most alike.
    """
    path: Any = librosa.sequence.dtw(
        X=chroma(first),
        Y=chroma(second),
        metric="cosine",  # pragma: no mutate SciPy reads it in any case
        backtrack=True,  # pragma: no mutate librosa's default
    )[1]
    pairs = np.asarray(path, dtype=np.int64)  # pragma: no mutate
    # librosa lists the path from the end.
    return pairs[::-1]


def chroma(audio: Audio) -> Spectrogram:
    """
    Pitch classes by frame, at the log-mel spectrogram's frame rate. The floor gives a silent
    frame a flat chroma, so rests pair with rests instead of failing.
    """
    classes: Any = librosa.feature.chroma_stft(
        y=audio,
        sr=SAMPLE_RATE,
        n_fft=N_FFT,  # pragma: no mutate librosa's default
        hop_length=MEL_HOP,
    )
    values = np.asarray(classes, dtype=np.float64)  # pragma: no mutate
    return CHROMA_FLOOR + values


def spectral_distance(first: Spectrogram, second: Spectrogram, pairs: Pairs) -> float | None:
    """
    Mean absolute difference in dB between paired log-mel frames, over the pairs where either
    frame is audible. None when no pair is.
    """
    a, b = first[:, pairs[:, 0]], second[:, pairs[:, 1]]
    ceiling = max(float(first.max()), float(second.max()))
    audible = np.maximum(a.max(axis=0), b.max(axis=0)) > max(
        ceiling - AUDIBLE_RANGE_DB, MEL_FLOOR_DB
    )
    if not audible.any():
        return None
    return float(np.abs(a - b)[:, audible].mean())


def pitch_errors(wanted_hz: Curve, wanted: Mask, made: npt.NDArray[np.void]) -> Curve:
    """Cents between the pitch asked for and the pitch tracked, where both sound."""
    frames = min(len(wanted_hz), len(made))
    made = made[:frames]
    both = wanted[:frames] & made["voiced"] & (made["loudnessDb"] > AUDIBLE_DB)
    return 1200 * np.abs(np.log2(made["f0Hz"][both] / wanted_hz[:frames][both]))


def loudness_errors(wanted_db: Curve, wanted: Mask, made: npt.NDArray[np.void]) -> Curve:
    """dB between the loudness asked for and the loudness made, where the request sounds."""
    frames = min(len(wanted_db), len(made))
    return np.abs(made["loudnessDb"][:frames] - wanted_db[:frames])[wanted[:frames]]


def moving(f0_hz: Curve) -> Mask:
    """Frames where the requested pitch is changing: slides, slurs and the steps between notes."""
    cents = 1200 * np.abs(np.diff(np.log2(f0_hz), prepend=np.log2(f0_hz[:1])))
    # A step of exactly one cent is never computed exactly, so either comparison will do.
    return cents > MOVING_CENTS_PER_FRAME  # pragma: no mutate


def summary(values: list[Curve]) -> dict[str, float | None]:
    """The median and 90th percentile of every value, or None for both when there are none."""
    joined = np.concatenate(values) if values else np.zeros(0)
    if not joined.size:
        return {"median": None, "p90": None}
    return {
        "median": round(float(np.median(joined)), 2),
        "p90": round(float(np.percentile(joined, 90)), 2),
    }
