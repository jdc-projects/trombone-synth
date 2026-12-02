"""The evaluation's metrics on signals whose differences are known."""

import numpy as np
import pytest

from tests.data.synth import hz, melody, table, tone
from trombone_model.data import features
from trombone_model.evaluation import metrics


def _distance(first: features.Audio, second: features.Audio) -> float | None:
    a, b = metrics.log_mel(first), metrics.log_mel(second)
    return metrics.spectral_distance(a, b, metrics.in_step(a, b))


def test_identical_audio_is_no_distance_apart() -> None:
    sound = melody([(48, 0.4), (53, 0.4)])

    assert _distance(sound, sound) == 0
    a = metrics.log_mel(sound)
    assert metrics.spectral_distance(a, a, metrics.aligned(sound, sound)) == 0


def test_level_alone_makes_no_distance_once_matched() -> None:
    sound = melody([(48, 0.4), (53, 0.4)])

    assert (_distance(sound, sound * 0.25) or 0) > 5
    assert _distance(metrics.level_matched(sound), metrics.level_matched(sound * 0.25)) == (
        pytest.approx(0, abs=1e-6)
    )


def test_a_different_sound_is_further_away() -> None:
    sound = melody([(48, 0.4), (53, 0.4)])
    other = melody([(50, 0.4), (55, 0.4)])

    assert (_distance(sound, other) or 0) > 2


def test_silence_on_both_sides_has_no_distance() -> None:
    quiet = np.zeros(features.SAMPLE_RATE // 2)

    assert _distance(quiet, quiet) is None
    assert metrics.level_matched(quiet) is quiet


def test_alignment_pairs_the_same_notes_played_at_another_speed() -> None:
    steady = melody([(48, 0.5), (52, 0.5), (55, 0.5), (60, 0.5)])
    rushed = melody([(48, 0.3), (52, 0.6), (55, 0.2), (60, 0.4)])
    a, b = metrics.log_mel(steady), metrics.log_mel(rushed)

    warped = metrics.spectral_distance(a, b, metrics.aligned(steady, rushed))
    unwarped = metrics.spectral_distance(a, b, metrics.in_step(a, b))

    assert warped is not None
    assert unwarped is not None
    assert warped < unwarped / 2


def test_alignment_pairs_rests_with_rests() -> None:
    gapped = melody([(48, 0.4), (None, 0.3), (52, 0.4)])
    closer = melody([(48, 0.3), (None, 0.5), (52, 0.4)])
    a, b = metrics.log_mel(gapped), metrics.log_mel(closer)

    assert metrics.spectral_distance(a, b, metrics.aligned(gapped, closer)) is not None


def test_pitch_error_is_the_known_offset_in_cents() -> None:
    made = features.extract(tone(220.0, 1.0))
    wanted = np.full(len(made), 220.0 * 2 ** (50 / 1200))

    errors = metrics.pitch_errors(wanted, np.ones(len(made), dtype=np.bool_), made)

    assert np.median(errors) == pytest.approx(50, abs=6)


def test_pitch_error_counts_only_frames_both_sound_and_the_render_is_audible() -> None:
    made = table(
        [220.0, 220.0, 220.0, 220.0], [-30.0, -30.0, -90.0, -80.0], [True, False, True, True]
    )

    errors = metrics.pitch_errors(np.full(4, 440.0), np.array([True, True, True, True]), made)

    assert errors.tolist() == [1200.0]


def test_loudness_error_is_the_known_gain_in_db() -> None:
    sound = tone(220.0, 1.0)
    wanted = features.loudness_db(sound)
    made = features.extract(sound * 0.5)

    errors = metrics.loudness_errors(wanted, np.ones(len(wanted), dtype=np.bool_), made)

    assert np.median(errors) == pytest.approx(6.02, abs=0.01)


def test_moving_frames_are_where_the_requested_pitch_changes() -> None:
    f0 = np.array([hz(48.0), hz(48.0), hz(48.05), hz(48.2), hz(48.2)])

    assert metrics.moving(f0).tolist() == [False, False, True, True, False]


def test_summary_is_the_median_and_90th_percentile() -> None:
    assert metrics.summary([np.arange(11.0), np.array([])]) == {"median": 5.0, "p90": 9.0}
    assert metrics.summary([np.array([])]) == {"median": None, "p90": None}
    assert metrics.summary([]) == {"median": None, "p90": None}
    assert metrics.summary([np.array([1.2345])]) == {"median": 1.23, "p90": 1.23}


def test_a_step_counts_as_moving_only_above_a_cent() -> None:
    under, over = 2 ** (0.9995 / 1200), 2 ** (1.0005 / 1200)

    assert metrics.moving(np.array([220.0, 220.0 * under])).tolist() == [False, False]
    assert metrics.moving(np.array([220.0, 220.0 * over])).tolist() == [False, True]


def test_log_mel_is_in_decibels_of_power() -> None:
    sound = tone(440.0, 0.5)
    loud, quiet = metrics.log_mel(sound), metrics.log_mel(sound * 0.5)
    peak = np.unravel_index(np.argmax(loud), loud.shape)

    assert loud.shape[0] == metrics.MEL_BANDS
    assert loud[peak] - quiet[peak] == pytest.approx(20 * np.log10(2), abs=1e-6)


def test_only_frames_audible_in_either_signal_count() -> None:
    first = np.array([[0.0, -90.0]])
    second = np.array([[-6.0, -80.0]])
    pairs = np.array([[0, 0], [1, 1]])

    assert metrics.spectral_distance(first, second, pairs) == 6.0


def test_chroma_names_the_pitch_class_at_the_log_mel_frame_rate() -> None:
    sound = np.concatenate([tone(440.0, 0.5), np.zeros(features.SAMPLE_RATE // 4)])
    classes = metrics.chroma(sound)

    assert classes.shape == (12, metrics.log_mel(sound).shape[1])
    # A is the tenth pitch class from C; a silent frame is flat, at the floor.
    assert int(np.argmax(classes[:, 10])) == 9
    assert classes[:, -1].tolist() == [metrics.CHROMA_FLOOR] * 12


def test_alignment_runs_from_the_first_frames_to_the_last() -> None:
    steady = melody([(48, 0.5), (52, 0.5)])
    rushed = melody([(48, 0.3), (52, 0.6)])

    pairs = metrics.aligned(steady, rushed)

    assert pairs[0].tolist() == [0, 0]
    ends = [metrics.log_mel(steady).shape[1] - 1, metrics.log_mel(rushed).shape[1] - 1]
    assert pairs[-1].tolist() == ends
    assert (np.diff(pairs, axis=0) >= 0).all()
