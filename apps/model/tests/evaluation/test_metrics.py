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
    made = table([220.0, 220.0, 220.0], [-30.0, -30.0, -90.0], [True, False, True])

    errors = metrics.pitch_errors(np.full(3, 440.0), np.array([True, True, True]), made)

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
