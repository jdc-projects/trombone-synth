"""The README's generated tables."""

from typing import Any

import pytest

from trombone_model.evaluation import report

SPREAD = {"median": 1.5, "p90": 4.0}
RESULTS: dict[str, Any] = {
    "models": {
        "professional": {
            "default": "model-professional-1",
            "larger": "model-professional-larger-3",
        },
        "mine": {"default": "model-mine-2"},
    },
    "training": {
        "professional": {
            "default": {"layers": 3, "hidden": 512, "steps": 30000},
            "larger": {"layers": 4, "hidden": 1024, "steps": 30000},
            "second-seed": {"layers": 3, "hidden": 512, "steps": 30000},
        },
        "mine": {"default": {"layers": 3, "hidden": 512, "steps": 30000}},
    },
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
    "variants": {
        "professional": [
            {
                "variant": "default",
                "validation": {"spectralDistanceDb": 8.0},
                "midiSpectralDistanceDb": 10.0,
            },
            {
                "variant": "larger",
                "validation": {"spectralDistanceDb": 7.25},
                "midiSpectralDistanceDb": 10.5,
            },
            {
                "variant": "second-seed",
                "validation": {"spectralDistanceDb": 8.5},
                "midiSpectralDistanceDb": None,
            },
        ],
        "mine": [
            {
                "variant": "default",
                "validation": {"spectralDistanceDb": 6.0},
                "testTunes": {"spectralDistanceDb": 9.0},
                "midiSpectralDistanceDb": 11.0,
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
    assert "deployed models, `model-professional-1`, `model-mine-2`, and" in filled
    assert "variants `model-professional-larger-3`." in filled
    assert "| Cup | test tunes | 2 | 64.2 | 7.50 | 1.50 (4.00) | n/a (n/a) |" in filled
    assert "| clockwork | Open | 9.00 | **6.50** | n/a |" in filled
    assert "| Open | 1.50 (4.00) | 1.50 (4.00) | 1.50 (4.00) |" in filled
    assert "| ode-to-joy | 0, 3 | 4.25 |" in filled
    assert report.replaced(filled, RESULTS) == filled


def test_tabulates_each_variant_with_the_noise_between_runs() -> None:
    section = report.section(RESULTS)

    assert (
        "| Variant | Network | Steps | Validation (dB) | MIDI against recordings (dB) |" in section
    )
    assert "| Larger | 4 layers of 1024 | 30,000 | 7.25 | 10.50 |" in section
    assert "| Default, second seed | 3 layers of 512 | 30,000 | 8.50 | n/a |" in section
    assert "the default: 0.50 dB on Validation, n/a dB on MIDI against recordings." in section
    # Only my model has test tunes to resynthesise, and it has no second seed here.
    assert "| Default | 3 layers of 512 | 30,000 | 6.00 | 9.00 | 11.00 |" in section
    assert "No second seed was trained, so the noise between runs is unknown." in section


def test_names_only_the_deployed_models_when_no_variant_is_trained() -> None:
    defaults: dict[str, Any] = {
        **RESULTS,
        "models": {"professional": {"default": "model-professional-1"}, "mine": {}},
    }

    section = report.section(defaults)

    assert "from the deployed models, `model-professional-1`. Errors" in section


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
