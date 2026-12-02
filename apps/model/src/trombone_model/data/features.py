"""Curves the model is conditioned on, defined once for training, evaluation and inference."""

from importlib.metadata import version
from typing import Any

import librosa
import numpy as np
import numpy.typing as npt

type Audio = npt.NDArray[np.float64]
type Curve = npt.NDArray[np.float64]
type Mask = npt.NDArray[np.bool_]

SAMPLE_RATE = 48_000
FRAME_RATE = 250
HOP = SAMPLE_RATE // FRAME_RATE
N_FFT = 2048
FLOOR_DB = -120.0

# pYIN, chosen on real glissandi (decision 0019). Tracking at 16 kHz is about twenty times quicker
# than at 48 kHz and loses nothing below its 1500 Hz ceiling.
PITCH_RATE = 16_000
PITCH_HOP = PITCH_RATE // FRAME_RATE
LOWEST_HZ = 50.0
HIGHEST_HZ = 1500.0
TRACKER = f"pyin (librosa {version('librosa')})"


def frame_count(samples: int) -> int:
    """Frames are centred on every hop from the first sample, so a frame covers the last one."""
    return samples // HOP + 1


# Lines marked `no mutate` state settings that equal the library's defaults, or casts to the type
# a value already has: mutating them changes nothing, so no test could tell.


def _a_weights() -> Curve:
    frequencies: Curve = librosa.fft_frequencies(sr=SAMPLE_RATE, n_fft=N_FFT)  # pragma: no mutate
    weighting: Any = librosa.A_weighting(frequencies)
    decibels: Curve = np.asarray(weighting, dtype=np.float64)  # pragma: no mutate
    return 10 ** (decibels / 10)


def loudness_db(audio: Audio) -> Curve:
    """A-weighted mean square of each frame, in dB relative to a full-scale sine."""
    window = np.hanning(N_FFT + 1)[:-1]
    spectrum: Any = librosa.stft(
        audio,
        n_fft=N_FFT,  # pragma: no mutate
        hop_length=HOP,
        window=window,  # pragma: no mutate
        center=True,  # pragma: no mutate
        pad_mode="constant",  # pragma: no mutate
    )
    power: Curve = np.abs(spectrum) ** 2
    # Parseval: every bin but the first and last stands for a positive and a negative frequency.
    sides = np.full(power.shape[0], 2.0)
    # Only the DC and Nyquist bins, which A-weighting all but silences, so a mistake here moves
    # the loudness by far less than any test could resolve.
    sides[[0, -1]] = 1.0  # pragma: no mutate
    mean_square = (sides * _a_weights()) @ power / (N_FFT * np.sum(window**2))
    with np.errstate(divide="ignore"):
        decibels = 10 * np.log10(2 * mean_square)
    return np.maximum(decibels, FLOOR_DB)


def fit_frames(values: npt.NDArray[Any], frames: int) -> npt.NDArray[Any]:
    """Resampling may leave the tracker a frame short or over."""
    if len(values) >= frames:  # pragma: no mutate an exact fit takes either branch
        return values[:frames]
    return np.concatenate([values, np.repeat(values[-1:], frames - len(values))])


def pitch(audio: Audio) -> tuple[Curve, Mask]:
    """f0 in Hz for every frame, held through unvoiced frames, and which frames are voiced."""
    frames = frame_count(len(audio))
    low: Audio = librosa.resample(audio, orig_sr=SAMPLE_RATE, target_sr=PITCH_RATE)
    tracked_f0, tracked_voiced, _probability = librosa.pyin(
        low,
        fmin=LOWEST_HZ,
        fmax=HIGHEST_HZ,
        sr=PITCH_RATE,
        frame_length=1024,  # pragma: no mutate pYIN's results barely move with one more sample
        hop_length=PITCH_HOP,
        center=True,  # pragma: no mutate
    )
    f0: Curve = fit_frames(np.asarray(tracked_f0, dtype=np.float64), frames)  # pragma: no mutate
    flags: Mask = np.asarray(tracked_voiced, dtype=np.bool_)  # pragma: no mutate
    # pYIN gives no pitch exactly where it hears no voice, so this only guards against a change.
    voiced: Mask = fit_frames(flags, frames) & ~np.isnan(f0)  # pragma: no mutate
    return _hold(f0, voiced), voiced


def _hold(f0: Curve, voiced: Mask) -> Curve:
    """Unvoiced frames keep the last voiced pitch, or the first one before any is voiced."""
    if not voiced.any():
        return np.full(len(f0), LOWEST_HZ)
    # Frames before the first voiced one are overwritten below, and after it the running maximum
    # is already at least its index, so the fill matters only for a lone voiced first frame.
    indices = np.where(voiced, np.arange(len(f0)), 0)  # pragma: no mutate
    np.maximum.accumulate(indices, out=indices)
    held = f0[indices]
    held[: np.argmax(voiced)] = f0[np.argmax(voiced)]
    return held


FEATURES = np.dtype([("f0Hz", "<f4"), ("loudnessDb", "<f4"), ("voiced", "?")])


def extract(audio: Audio) -> npt.NDArray[np.void]:
    """Every curve for one file, frame by frame."""
    f0, voiced = pitch(audio)
    table = np.zeros(len(f0), dtype=FEATURES)
    table["f0Hz"] = f0
    table["loudnessDb"] = loudness_db(audio)
    table["voiced"] = voiced
    return table
