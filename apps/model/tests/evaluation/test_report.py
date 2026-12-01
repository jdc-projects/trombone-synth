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
