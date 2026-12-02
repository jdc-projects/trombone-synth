import numpy as np
import pytest

from tests.data.synth import glide, silence, tone
from trombone_model.data.features import (
    FLOOR_DB,
    HOP,
    PITCH_HOP,
    SAMPLE_RATE,
    extract,
    fit_frames,
    frame_count,
    loudness_db,
    pitch,
)


def sine(hz: float, amplitude: float = 1.0) -> np.ndarray:
    return amplitude * np.sin(2 * np.pi * hz * np.arange(SAMPLE_RATE) / SAMPLE_RATE)


def middle(curve: np.ndarray) -> float:
    return float(np.median(curve[50:-50]))


def test_a_full_scale_sine_at_1_khz_is_0_db() -> None:
    assert middle(loudness_db(sine(1000))) == pytest.approx(0, abs=0.2)


def test_halving_the_amplitude_takes_6_db_off() -> None:
    difference = middle(loudness_db(sine(1000))) - middle(loudness_db(sine(1000, 0.5)))
    assert difference == pytest.approx(20 * np.log10(2), abs=0.05)


def test_low_frequencies_are_a_weighted() -> None:
    # A-weighting is -19.1 dB at 100 Hz.
    assert middle(loudness_db(sine(100))) == pytest.approx(-19.1, abs=0.3)


def test_silence_sits_on_the_floor() -> None:
    assert set(loudness_db(np.zeros(SAMPLE_RATE)).tolist()) == {FLOOR_DB}


@pytest.mark.parametrize("samples", [HOP * 100, HOP * 100 + 1, HOP * 100 - 1, 12_345])
def test_every_curve_has_one_frame_per_hop(samples: int) -> None:
    audio = tone(220, samples / SAMPLE_RATE)
    table = extract(audio)
    assert len(table) == frame_count(samples) == samples // HOP + 1
    assert len(loudness_db(audio)) == len(pitch(audio)[0]) == len(table)


def test_tracks_a_steady_note_within_a_few_cents() -> None:
    f0, voiced = pitch(tone(220, 1))
    assert voiced[25:-25].all()
    cents = 1200 * np.log2(f0[25:-25] / 220)
    assert np.abs(cents).max() < 10


def test_pitch_and_loudness_share_their_frames() -> None:
    table = extract(np.concatenate([silence(0.5), tone(330, 0.5, ramp=0.002), silence(0.5)]))
    # Where the frame's energy is half the note's.
    loud = np.flatnonzero(table["loudnessDb"] > middle(table["loudnessDb"][125:250]) - 3)
    voiced = np.flatnonzero(table["voiced"])
    # The note runs from frame 125 to 250.
    assert abs(int(loud[0]) - 125) <= 1
    assert abs(int(loud[-1]) - 250) <= 1
    # The tracker's longer window widens what it voices evenly at both ends, by under half of it.
    assert abs((voiced[0] + voiced[-1]) - (loud[0] + loud[-1])) <= 2
    assert 0 <= loud[0] - voiced[0] <= 1024 / PITCH_HOP / 2


def test_holds_the_pitch_through_unvoiced_frames() -> None:
    f0, voiced = pitch(np.concatenate([silence(0.3), tone(220, 0.4), silence(0.3), tone(330, 0.4)]))
    first, last = np.flatnonzero(voiced)[[0, -1]]
    # Before the first note it takes that note's pitch; after a note it keeps it.
    assert f0[:first] == pytest.approx(f0[first])
    gap = slice(int(first) + 115, int(first) + 160)
    assert not voiced[gap].any()
    assert 1200 * abs(np.log2(f0[gap] / 220)).max() < 20
    assert 1200 * abs(np.log2(f0[last] / 330)) < 20


def test_silence_is_unvoiced_at_the_lowest_pitch() -> None:
    f0, voiced = pitch(np.zeros(SAMPLE_RATE // 2))
    assert not voiced.any()
    assert (f0 > 0).all()


def test_evens_out_a_tracker_a_frame_short_or_over() -> None:
    assert fit_frames(np.array([1.0, 2.0]), 4).tolist() == [1, 2, 2, 2]
    assert fit_frames(np.array([1.0, 2.0, 3.0]), 5).tolist() == [1, 2, 3, 3, 3]
    assert fit_frames(np.array([1.0, 2.0, 3.0]), 2).tolist() == [1, 2]


def test_follows_slow_and_fast_slides_without_flattening_them() -> None:
    # B flat 3 to E3 and back, over a second each way, then over a quarter of one: a quick slide.
    audio, note = glide(
        [(0, 58), (0.3, 58), (1.3, 52), (2.3, 58), (2.6, 58), (2.85, 52), (3.1, 58), (3.4, 58)]
    )
    f0, voiced = pitch(audio)
    frames = np.arange(len(f0))
    inner = (frames > 15) & (frames < len(f0) - 15)
    assert voiced[inner].all()
    true = note[np.minimum(frames * HOP, len(note) - 1)]
    cents = 100 * np.abs(12 * np.log2(f0 / 440) + 69 - true)[inner]
    # Flattening would leave the quick slide's turn hundreds of cents short.
    assert np.percentile(cents, 95) < 15
    assert cents.max() < 40


def test_holds_the_pitch_after_a_note_that_starts_at_once() -> None:
    f0, voiced = pitch(np.concatenate([tone(220, 0.4, ramp=0.001), silence(0.3)]))
    assert voiced[0]
    assert not voiced[-20:].any()
    last = np.flatnonzero(voiced)[-1]
    assert f0[-20:] == pytest.approx(f0[last])
