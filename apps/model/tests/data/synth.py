"""Tiny synthetic audio and curves for the data tests."""

import librosa
import numpy as np
import numpy.typing as npt

from trombone_model.data.features import (
    FEATURES,
    HOP,
    SAMPLE_RATE,
    Audio,
    Curve,
    Mask,
    loudness_db,
)


def tone(hz: float, seconds: float, amplitude: float = 0.5, ramp: float = 0.02) -> Audio:
    """A few harmonics, faded in and out so the edges do not click."""
    time = np.arange(round(seconds * SAMPLE_RATE)) / SAMPLE_RATE
    wave = sum(np.sin(2 * np.pi * hz * k * time) / k for k in (1, 2, 3))
    fade = np.minimum(1, np.minimum(time, time[::-1]) / ramp)
    return amplitude * fade * wave / 1.5


def melody(steps: list[tuple[float | None, float]], amplitude: float = 0.5) -> Audio:
    """
    (MIDI note, seconds) steps played without a break, the pitch sliding over 20 ms between
    them; a None note is a rest.
    """
    track = np.concatenate(
        [
            np.full(round(seconds * SAMPLE_RATE), np.nan if midi is None else hz(midi))
            for midi, seconds in steps
        ]
    )
    sounding = ~np.isnan(track)
    glide = SAMPLE_RATE // 50
    held = np.interp(np.arange(len(track)), np.flatnonzero(sounding), track[sounding])
    smooth = np.convolve(
        np.pad(held, glide // 2, mode="edge"), np.ones(glide) / glide, mode="valid"
    )[: len(track)]
    phase = 2 * np.pi * np.cumsum(smooth) / SAMPLE_RATE
    edges = np.convolve(
        sounding.astype(np.float64), np.ones(SAMPLE_RATE // 100) / (SAMPLE_RATE // 100), mode="same"
    )
    return amplitude * edges * sum(np.sin(k * phase) / k for k in (1, 2, 3)) / 1.5


def glide(knots: list[tuple[float, float]], amplitude: float = 0.5) -> tuple[Audio, Audio]:
    """
    A tone sliding straight, in semitones, between (seconds, MIDI note) knots, with a trombone's
    strong upper harmonics; and the note it plays at every sample.
    """
    times, notes = zip(*knots, strict=True)
    note = np.interp(np.arange(round(times[-1] * SAMPLE_RATE)) / SAMPLE_RATE, times, notes)
    phase = 2 * np.pi * np.cumsum(hz(note)) / SAMPLE_RATE
    wave = sum(np.sin(k * phase) * min(1.0, (6 / k) ** 2) for k in range(1, 25))
    fade = np.minimum(1, np.minimum(np.arange(len(note)), np.arange(len(note))[::-1]) / 480)
    return amplitude * fade * wave / np.abs(wave).max(), note


def silence(seconds: float, noise: float = 0.0) -> Audio:
    generator = np.random.default_rng(0)
    return noise * generator.standard_normal(round(seconds * SAMPLE_RATE))


def table(f0: list[float], loudness: list[float], voiced: list[bool]) -> npt.NDArray[np.void]:
    rows = np.zeros(len(f0), dtype=FEATURES)
    rows["f0Hz"], rows["loudnessDb"], rows["voiced"] = f0, loudness, voiced
    return rows


def hz[T: (float, Audio)](note: T) -> T:
    return 440 * 2 ** ((note - 69) / 12)


QUICK_WINDOW = 8192


def quick_pitch(audio: Audio) -> tuple[Curve, Mask]:
    """
    A stand-in for the pitch tracker, many times quicker, for tests about what is done with the
    curves rather than how they are found: the strongest spectral peak of each frame, which on
    these tones is the fundamental, where the frame's loudness is within 40 dB of the loudest.
    """
    spectrum: npt.NDArray[np.float64] = np.abs(
        librosa.stft(audio, n_fft=QUICK_WINDOW, hop_length=HOP, center=True)
    )
    peak = spectrum.argmax(axis=0)
    inner = np.clip(peak, 1, spectrum.shape[0] - 2)
    columns = np.arange(int(spectrum.shape[1]))
    below, at, above = (spectrum[inner + step, columns] for step in (-1, 0, 1))
    # The top of a parabola through the peak and its neighbours, between bins.
    curvature = np.minimum(below - 2 * at + above, -1e-12)
    offset = np.clip(0.5 * (below - above) / curvature, -0.5, 0.5)
    f0: Curve = (inner + offset) * SAMPLE_RATE / QUICK_WINDOW
    # Voicing from the short window the loudness uses, so a rest between notes is heard.
    loudness = loudness_db(audio)
    voiced: Mask = loudness > loudness.max() - 40
    if not voiced.any():
        return np.full(len(f0), 50.0), voiced
    last = np.maximum.accumulate(np.where(voiced, np.arange(len(f0)), 0))
    held = f0[last]
    held[: np.argmax(voiced)] = f0[np.argmax(voiced)]
    return held, voiced
