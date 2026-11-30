from pathlib import Path

import numpy as np
import pytest
import soundfile as sf

from tests.data.synth import silence, tone
from trombone_model.data.audio import (
    PADDING,
    PEAK,
    PreparationError,
    duration,
    find_notes,
    load,
    normalise,
    save,
    trim,
)
from trombone_model.data.features import SAMPLE_RATE


def notes(levels: list[float], noise: float) -> np.ndarray:
    """Notes of 1 s at the given amplitudes, 0.6 s apart, over a noise floor."""
    parts = [silence(0.6, noise)]
    for level in levels:
        parts += [tone(220, 1, level) + silence(1, noise), silence(0.6, noise)]
    return np.concatenate(parts)


@pytest.mark.parametrize(
    ("levels", "noise"),
    [
        ([0.5, 0.5, 0.5], 0.0),
        # Quiet notes over hum: a threshold set from the peak alone would join them.
        ([0.5, 0.01, 0.01, 0.5], 0.001),
    ],
)
def test_finds_each_note_in_a_multi_note_file(levels: list[float], noise: float) -> None:
    audio = notes(levels, noise)
    spans = find_notes(audio, len(levels))
    starts = [round((0.6 + 1.6 * index) * SAMPLE_RATE) for index in range(len(levels))]
    for (start, end), expected in zip(spans, starts, strict=True):
        assert expected - PADDING - SAMPLE_RATE // 50 <= start <= expected
        assert expected + SAMPLE_RATE <= end <= expected + SAMPLE_RATE + PADDING + SAMPLE_RATE // 50


def test_refuses_a_file_without_the_named_number_of_notes() -> None:
    with pytest.raises(PreparationError, match="4 notes"):
        find_notes(notes([0.5, 0.5, 0.5], 0.0), 4)


def test_ignores_blips_and_breaths() -> None:
    audio = notes([0.5, 0.5], 0.0)
    click = round(0.3 * SAMPLE_RATE)
    audio[click : click + 100] = 0.5
    breath = round(1.2 * SAMPLE_RATE)
    audio[breath : breath + SAMPLE_RATE // 10] = 0
    assert len(find_notes(audio, 2)) == 2


def test_trims_silence_and_keeps_a_little_either_side() -> None:
    note = tone(220, 0.25)
    trimmed = trim(np.concatenate([silence(0.5), note, silence(0.7)]))
    assert len(note) < len(trimmed) <= len(note) + 2 * PADDING + SAMPLE_RATE // 25


def test_refuses_a_silent_file() -> None:
    with pytest.raises(PreparationError, match="silent"):
        trim(np.zeros(SAMPLE_RATE))


def test_one_gain_for_a_whole_source_keeps_its_dynamics() -> None:
    quiet, loud = normalise([tone(220, 0.1, 0.05), tone(220, 0.1, 0.2)])
    assert np.abs(loud).max() == pytest.approx(PEAK)
    assert np.abs(quiet).max() == pytest.approx(PEAK / 4)


def test_loads_any_file_as_one_channel_at_48_khz(tmp_path: Path) -> None:
    path = tmp_path / "stereo.aiff"
    left = np.sin(2 * np.pi * 220 * np.arange(44_100) / 44_100)
    sf.write(path, np.stack([left, -left], axis=1), 44_100)
    audio = load(path)
    assert abs(len(audio) - SAMPLE_RATE) <= 1
    assert np.abs(audio).max() < 1e-3
    assert duration(path) == pytest.approx(1)


def test_saves_24_bit_flac_that_loads_back(tmp_path: Path) -> None:
    audio = tone(220, 0.1)
    save(tmp_path / "nested" / "take.flac", audio)
    info = sf.info(str(tmp_path / "nested" / "take.flac"))
    assert (info.samplerate, info.subtype, info.format) == (SAMPLE_RATE, "PCM_24", "FLAC")
    assert load(tmp_path / "nested" / "take.flac") == pytest.approx(audio, abs=1e-6)


def test_an_offset_does_not_read_as_sound() -> None:
    note = tone(220, 0.25)
    trimmed = trim(0.01 + np.concatenate([silence(0.5), note, silence(0.7)]))
    assert len(trimmed) <= len(note) + 2 * PADDING + SAMPLE_RATE // 25
    assert len(find_notes(0.01 + notes([0.5, 0.5], 0.0), 2)) == 2
