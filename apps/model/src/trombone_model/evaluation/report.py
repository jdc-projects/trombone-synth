"""The evaluation's tables, written into the README between its markers."""

from typing import Any

from trombone_model.evaluation import metrics

START = "<!-- evaluation:start -->"
END = "<!-- evaluation:end -->"

NAMES = {
    "sampled": "Sampled",
    "professional": "Professional",
    "open": "Open",
    "cup": "Cup",
    "harmon": "Harmon",
}


def _number(value: float | None) -> str:
    return "n/a" if value is None else f"{value:.2f}"


def _spread(summary: dict[str, float | None]) -> str:
    return f"{_number(summary['median'])} ({_number(summary['p90'])})"


def _table(header: list[str], rows: list[list[str]]) -> list[str]:
    lines = ["| " + " | ".join(header) + " |", "|" + "|".join(" --- " for _ in header) + "|"]
    return lines + ["| " + " | ".join(row) + " |" for row in rows]


def _resynthesis(rows: list[dict[str, Any]]) -> list[str]:
    header = ["Voice", "Audio", "Takes", "Seconds", "Spectral (dB)", "Pitch (cents)", "Loud (dB)"]
    return _table(
        header,
        [
            [
                NAMES[row["voice"]],
                row["set"],
                str(row["takes"]),
                f"{row['seconds']:.1f}",
                _number(row["spectralDistanceDb"]),
                _spread(row["pitchErrorCents"]),
                _spread(row["loudnessErrorDb"]),
            ]
            for row in rows
        ],
    )


def _against_recordings(rows: list[dict[str, Any]]) -> list[str]:
    sources = list(rows[0]["spectralDistanceDb"]) if rows else []
    table: list[list[str]] = []
    for row in rows:
        distances = row["spectralDistanceDb"]
        known = [value for value in distances.values() if value is not None]
        best = min(known) if known else None
        table.append(
            [row["melody"], NAMES[row["voice"]]]
            + [
                f"**{_number(value)}**" if value is not None and value == best else _number(value)
                for value in distances.values()
            ]
        )
    return _table(["Tune", "Recorded in"] + [NAMES[source] for source in sources], table)


def _professional_against_open(study: dict[str, Any]) -> list[str]:
    models = _table(
        ["Model", "Pitch, held (cents)", "Pitch, moving (cents)", "Loudness (dB)"],
        [
            [
                NAMES[row["voice"]],
                _spread(row["pitchErrorHeldCents"]),
                _spread(row["pitchErrorMovingCents"]),
                _spread(row["loudnessErrorDb"]),
            ]
            for row in study["models"]
        ],
    )
    melodies = _table(
        ["Melody", "Notes moved (professional, open)", "Spectral distance between them (dB)"],
        [
            [
                row["melody"],
                f"{row['notesMoved']['professional']}, {row['notesMoved']['open']}",
                _number(row["spectralDistanceDb"]),
            ]
            for row in study["melodies"]
        ],
    )
    return [*models, "", *melodies]


MODEL_NAMES = {"professional": "Professional model", "mine": "My model"}

VARIANT_NAMES = {
    "default": "Default",
    "longer": "Longer",
    "larger": "Larger",
    "larger-longer": "Larger and longer",
    "second-seed": "Default, second seed",
}


def _variant_measures(row: dict[str, Any]) -> dict[str, float | None]:
    """The single figures a variant is compared on."""
    measures: dict[str, float | None] = {"Validation (dB)": row["validation"]["spectralDistanceDb"]}
    if "testTunes" in row:
        measures["Test tunes (dB)"] = row["testTunes"]["spectralDistanceDb"]
    measures["MIDI against recordings (dB)"] = row["midiSpectralDistanceDb"]
    return measures


def noise(rows: list[dict[str, Any]]) -> dict[str, float | None]:
    """How far the second seed lands from the default on each measure: the noise between runs."""
    by_variant = {row["variant"]: _variant_measures(row) for row in rows}
    if "default" not in by_variant or "second-seed" not in by_variant:
        return {}
    gaps: dict[str, float | None] = {}
    for name, first in by_variant["default"].items():
        second = by_variant["second-seed"][name]
        gaps[name] = None if first is None or second is None else round(abs(first - second), 2)
    return gaps


def _variants(model: str, rows: list[dict[str, Any]], training: dict[str, Any]) -> list[str]:
    header = ["Variant", "Network", "Steps", *(_variant_measures(rows[0]) if rows else {})]
    lines: list[list[str]] = []
    for row in rows:
        run = training[row["variant"]]
        lines.append(
            [
                VARIANT_NAMES[row["variant"]],
                f"{run['layers']} layers of {run['hidden']}",
                f"{run['steps']:,}",
                *(_number(value) for value in _variant_measures(row).values()),
            ]
        )
    table = _table(header, lines)
    gaps = noise(rows)
    between = (
        "Noise between runs, the second seed's distance from the default: "
        + ", ".join(
            f"{_number(value)} dB on {name.removesuffix(' (dB)')}" for name, value in gaps.items()
        )
        + "."
        if gaps
        else "No second seed was trained, so the noise between runs is unknown."
    )
    return [f"{MODEL_NAMES[model]}:", "", *table, "", between]


def definitions() -> dict[str, str]:
    """What each measure means, worded once for the README and the app."""
    return {
        "Spectral distance": (
            f"mean absolute difference between {metrics.MEL_BANDS}-band log-mel spectra"
            f" ({metrics.N_FFT}-sample FFT, 100 frames a second), over frames within"
            f" {metrics.AUDIBLE_RANGE_DB:.0f} dB of the louder signal's peak, after scaling each"
            f" signal so its {metrics.LOUD_PERCENTILE}th-percentile loudness is the same."
            " Recordings and MIDI renders are trimmed of silence and aligned by dynamic time"
            " warping on chroma."
        ),
        "Pitch error": (
            "cents between the pitch asked for and the pitch pYIN tracks in the render, where"
            f" both are voiced and the render is above {metrics.AUDIBLE_DB:.0f} dB. pYIN reports"
            " pitch on a grid of tenths of a semitone (10 cents), so smaller errors are not"
            " resolved."
        ),
        "Loudness error": (
            "dB between the A-weighted loudness asked for and that of the render, where the"
            " request sounds."
        ),
        "Validation, test tunes": (
            "spectral distance of resynthesis, pooled over every voice of the model: the"
            " validation takes no model trained on, and for my model the test tunes."
        ),
        "MIDI against recordings": (
            "mean spectral distance of the model's renders of the test tunes' MIDI to my"
            " recordings of them: the professional voice against every recording, my model in the"
            " voice each was recorded in."
        ),
        "Moving": (
            "the requested pitch changes by more than"
            f" {metrics.MOVING_CENTS_PER_FRAME:.0f} cent from one frame (4 ms) to the next."
        ),
    }


def training(run: dict[str, Any]) -> dict[str, Any]:
    """How a deployed model was trained, from its `run.json`."""
    network = run["settings"]["network"]
    schedule = run["settings"]["training"]
    return {
        "tag": run["releaseTag"],
        "voices": run["settings"]["voices"],
        "hardware": run["hardware"],
        "steps": run["steps"],
        "batch": schedule["batch"],
        "excerptSeconds": schedule["excerpt_seconds"],
        "hidden": network["hidden"],
        "layers": network["layers"],
        "recurrent": network["recurrent"],
        "trainingMinutes": round(run["trainingSeconds"] / 60, 1),
        "podMinutes": round(run["durationSeconds"] / 60, 1),
        "costUsd": round(run["costUsd"], 2),
    }


def for_app(results: dict[str, Any]) -> dict[str, Any]:
    """The results as the app's "How it works" page shows them, with the definitions."""
    return {**results, "definitions": definitions()}


def section(results: dict[str, Any]) -> str:
    """The generated part of the results section."""
    deployed = ", ".join(
        f"`{variants['default']}`"
        for variants in results["models"].values()
        if "default" in variants
    )
    others = ", ".join(
        f"`{tag}`"
        for variants in results["models"].values()
        for variant, tag in variants.items()
        if variant != "default"
    )
    lines = [
        START,
        "",
        f"Generated by `npm run evaluate` from the deployed models, {deployed}"
        + (f", and for the variants {others}." if others else ".")
        + " Errors are given as median (90th percentile).",
        "",
        "#### Resynthesis",
        "",
        *_resynthesis(results["resynthesis"]),
        "",
        "#### MIDI renders against my recordings",
        "",
        "Spectral distance to the recording, closest in bold.",
        "",
        *_against_recordings(results["midiAgainstRecordings"]),
        "",
        "#### Professional against open",
        "",
        *_professional_against_open(results["professionalAgainstOpen"]),
        "",
        "#### Variants",
        "",
        "Spectral distance of each variant, lower is closer. A variant's difference from the"
        " default counts only if it is larger than the noise between runs.",
        "",
        *(
            line
            for model, rows in results["variants"].items()
            for line in [*_variants(model, rows, results["training"][model]), ""]
        ),
        "#### Definitions",
        "",
        *(f"- **{term}:** {meaning}" for term, meaning in definitions().items()),
        "",
        END,
    ]
    return "\n".join(lines)


def replaced(readme: str, results: dict[str, Any]) -> str:
    """The README with its generated results replaced."""
    if START not in readme or END not in readme:
        raise ValueError(f"The README has no {START} … {END} section to fill")
    before, rest = readme.split(START, 1)
    after = rest.split(END, 1)[1]
    return before + section(results) + after
