"""The README's generated tables."""

from typing import Any

import pytest

from trombone_model.evaluation import report

SPREAD = {"median": 1.5, "p90": 4.0}
RESULTS: dict[str, Any] = {
    "models": {"professional": "model-professional-1", "mine": "model-mine-2"},
    "resynthesis": [
        {
            "set": "test tunes",
            "voice": "cup",
            "takes": 2,
            "seconds": 64.25,
            "spectralDistanceDb": 7.5,
            "pitchErrorCents": SPREAD,
            "loudnessErrorDb": {"median": None, "p90": None},
        }
    ],
    "midiAgainstRecordings": [
        {
            "melody": "clockwork",
            "voice": "open",
            "spectralDistanceDb": {"sampled": 9.0, "open": 6.5, "cup": None},
        }
    ],
    "professionalAgainstOpen": {
        "models": [
            {
                "voice": "open",
                "pitchErrorHeldCents": SPREAD,
                "pitchErrorMovingCents": SPREAD,
                "loudnessErrorDb": SPREAD,
            }
        ],
        "melodies": [
            {
                "melody": "ode-to-joy",
                "notesMoved": {"professional": 0, "open": 3},
                "spectralDistanceDb": 4.25,
            }
        ],
    },
}


def test_fills_the_readme_between_its_markers_and_keeps_the_rest() -> None:
    readme = f"# Title\n\n{report.START}\nold\n{report.END}\n\nAfter\n"

    filled = report.replaced(readme, RESULTS)

    assert filled.startswith("# Title\n\n<!-- evaluation:start -->\n")
    assert filled.endswith("<!-- evaluation:end -->\n\nAfter\n")
    assert "\nold\n" not in filled
    assert "`model-professional-1`, `model-mine-2`" in filled
    assert "| Cup | test tunes | 2 | 64.2 | 7.50 | 1.50 (4.00) | n/a (n/a) |" in filled
    assert "| clockwork | Open | 9.00 | **6.50** | n/a |" in filled
    assert "| Open | 1.50 (4.00) | 1.50 (4.00) | 1.50 (4.00) |" in filled
    assert "| ode-to-joy | 0, 3 | 4.25 |" in filled
    assert report.replaced(filled, RESULTS) == filled


def test_refuses_a_readme_without_markers() -> None:
    with pytest.raises(ValueError, match="no <!-- evaluation:start -->"):
        report.replaced("# Title\n", RESULTS)


def test_a_study_with_no_rows_gives_an_empty_table() -> None:
    empty: dict[str, Any] = {**RESULTS, "midiAgainstRecordings": []}

    assert "| Tune | Recorded in |" in report.section(empty)


def test_summarises_how_a_model_was_trained_from_its_run() -> None:
    run = {
        "releaseTag": "model-mine-2",
        "hardware": "NVIDIA GeForce RTX 3090",
        "steps": 30000,
        "trainingSeconds": 2558.4,
        "durationSeconds": 2890.6,
        "costUsd": 0.4015,
        "settings": {
            "voices": ["open", "cup"],
            "network": {"hidden": 512, "layers": 3, "recurrent": 512},
            "training": {"batch": 16, "excerpt_seconds": 1.0},
        },
    }

    assert report.training(run) == {
        "tag": "model-mine-2",
        "voices": ["open", "cup"],
        "hardware": "NVIDIA GeForce RTX 3090",
        "steps": 30000,
        "batch": 16,
        "excerptSeconds": 1.0,
        "hidden": 512,
        "layers": 3,
        "recurrent": 512,
        "trainingMinutes": 42.6,
        "podMinutes": 48.2,
        "costUsd": 0.4,
    }


def test_the_app_and_the_readme_give_the_same_definitions() -> None:
    published = report.for_app(RESULTS)

    assert published["models"] == RESULTS["models"]
    for term, meaning in published["definitions"].items():
        assert f"- **{term}:** {meaning}" in report.section(RESULTS)
