"""The studies of the model evaluation spec, from the app's curves and the recordings to results."""

import json
from collections.abc import Callable, Iterator
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import numpy as np

from trombone_model.data import audio, features, splits
from trombone_model.data.features import Audio, Curve, Mask
from trombone_model.evaluation import metrics
from trombone_model.serving.handler import Model
from trombone_model.synth import weights
from trombone_model.training import excerpts

type Log = Callable[[str], None]
type Row = dict[str, Any]

# The sources a test tune's MIDI is played through, the sampled baseline first.
SOURCES = ("sampled", "professional", "open", "cup", "harmon")
MINE = ("open", "cup", "harmon")


@dataclass(frozen=True)
class Inputs:
    """What the app's TypeScript wrote for each melody: curves for every voice, and the sampled
    trombone."""

    folder: Path

    def index(self) -> dict[str, Any]:
        return json.loads((self.folder / "index.json").read_text())

    def melodies(self, group: str | None = None) -> list[str]:
        return [
            melody["id"]
            for melody in self.index()["melodies"]
            if group is None or melody["group"] == group
        ]

    def performance(self, melody: str, voice: str) -> dict[str, Any]:
        return json.loads((self.folder / melody / f"{voice}.json").read_text())

    def sampled(self, melody: str) -> Audio:
        return audio.load(self.folder / melody / "sampled.wav")


@dataclass
class Renders:
    """Every melody rendered once per voice, kept as FLAC for listening beside the results."""

    models: dict[str, Model]
    inputs: Inputs
    out: Path
    made: dict[tuple[str, str], Audio] = field(default_factory=lambda: {})

    def __call__(self, melody: str, voice: str) -> Audio:
        if (melody, voice) not in self.made:
            if voice == "sampled":
                rendered = self.inputs.sampled(melody)
            else:
                performance = self.inputs.performance(melody, voice)
                rendered = weights.render(
                    self.models[voice].voice,
                    voice,
                    np.asarray(performance["f0Hz"], dtype=np.float64),
                    np.asarray(performance["loudnessDb"], dtype=np.float64),
                )
            audio.save(self.out / melody / f"{voice}.flac", rendered)
            self.made[melody, voice] = rendered
        return self.made[melody, voice]


@dataclass(frozen=True)
class Take:
    """Audio and the curves it was measured to have."""

    audio: Audio
    f0_hz: Curve
    loudness_db: Curve
    voiced: Mask


def measured(recording: Audio) -> Take:
    table = features.extract(recording)
    return Take(
        recording,
        table["f0Hz"].astype(np.float64),
        table["loudnessDb"].astype(np.float64),
        table["voiced"],
    )


def recording_gain(folder: Path) -> float:
    """
    The one gain the dataset gave the recordings, bringing the loudest peak of those it trained on
    to -1 dB, so a test tune reaches the model at the level its training data had.
    """
    trained = [path for path in folder.glob("*/*.flac") if not splits.held_out(path)]
    peak = max(float(np.abs(audio.load(path)).max()) for path in trained)
    return audio.PEAK / peak


def _resynthesised(model: Model, voice: str, takes: list[Take]) -> Row:
    cents: list[Curve] = []
    decibels: list[Curve] = []
    distances: list[float] = []
    for take in takes:
        made = weights.render(model.voice, voice, take.f0_hz, take.loudness_db)
        made = made[: len(take.audio)]
        table = features.extract(made)
        cents.append(metrics.pitch_errors(take.f0_hz, take.voiced, table))
        decibels.append(metrics.loudness_errors(take.loudness_db, take.voiced, table))
        first, second = (metrics.log_mel(metrics.level_matched(x)) for x in (take.audio, made))
        distance = metrics.spectral_distance(first, second, metrics.in_step(first, second))
        if distance is not None:
            distances.append(distance)
    return {
        "voice": voice,
        "takes": len(takes),
        "seconds": round(sum(len(take.audio) for take in takes) / features.SAMPLE_RATE, 1),
        "spectralDistanceDb": round(float(np.mean(distances)), 2) if distances else None,
        "pitchErrorCents": metrics.summary(cents),
        "loudnessErrorDb": metrics.summary(decibels),
    }


def _validation(folder: Path, voices: tuple[str, ...]) -> Iterator[tuple[str, list[Take]]]:
    takes = excerpts.load(folder, "validation", voices)
    for index, voice in enumerate(voices):
        mine = [take for take in takes if take.voice == index]
        if mine:
            yield (
                voice,
                [
                    Take(
                        take.audio.astype(np.float64),
                        take.f0_hz.astype(np.float64),
                        take.loudness_db.astype(np.float64),
                        take.voiced,
                    )
                    for take in mine
                ],
            )


def resynthesis(models: dict[str, Model], data: Path, recordings: Path, log: Log) -> list[Row]:
    """
    Each model renders the curves measured from audio it never trained on: every voice's
    validation takes, and for my voices the test tunes, which no model ever saw.
    """
    rows: list[Row] = []
    sets = [
        ("professional", ("professional",)),
        ("mine", MINE),
    ]
    for dataset, voices in sets:
        for voice, takes in _validation(data / dataset, voices):
            log(f"Resynthesis: {voice}, {len(takes)} validation takes")
            rows.append({"set": "validation"} | _resynthesised(models[voice], voice, takes))
    gain = recording_gain(recordings)
    for voice in MINE:
        tunes = sorted((recordings / "test").glob(f"{voice}_*.flac"))
        if not tunes:
            continue
        log(f"Resynthesis: {voice}, {len(tunes)} test tunes")
        takes = [measured(audio.load(path) * gain) for path in tunes]
        rows.append({"set": "test tunes"} | _resynthesised(models[voice], voice, takes))
    return rows


def midi_against_recordings(renders: Renders, recordings: Path, log: Log) -> list[Row]:
    """
    Each test tune's MIDI through every source, against my recording of it in each voice, aligned
    by dynamic time warping.
    """
    rows: list[Row] = []
    for melody in renders.inputs.melodies("test"):
        for voice in MINE:
            path = recordings / "test" / f"{voice}_{melody}.flac"
            if not path.exists():
                continue
            log(f"MIDI against the recording: {melody}, {voice}")
            real = metrics.level_matched(audio.trim(audio.load(path)))
            real_mel = metrics.log_mel(real)
            distances: dict[str, float | None] = {}
            for source in SOURCES:
                made = metrics.level_matched(audio.trim(renders(melody, source)))
                pairs = metrics.aligned(real, made)
                distance = metrics.spectral_distance(real_mel, metrics.log_mel(made), pairs)
                distances[source] = None if distance is None else round(distance, 2)
            rows.append({"melody": melody, "voice": voice, "spectralDistanceDb": distances})
    return rows


def _followed(renders: Renders, melody: str, voice: str, quietest: float) -> dict[str, Any]:
    """How closely one render follows the curves it was given, held and moving apart."""
    performance = renders.inputs.performance(melody, voice)
    f0 = np.asarray(performance["f0Hz"], dtype=np.float64)
    loudness = np.asarray(performance["loudnessDb"], dtype=np.float64)
    table = features.extract(renders(melody, voice))
    sounding = loudness >= quietest
    moving = metrics.moving(f0)
    return {
        "held": metrics.pitch_errors(f0, sounding & ~moving, table),
        "moving": metrics.pitch_errors(f0, sounding & moving, table),
        "loudness": metrics.loudness_errors(loudness, sounding, table),
        "notesMoved": int(performance["notesMoved"]),
    }


def professional_against_open(
    renders: Renders, quietest: dict[str, float], log: Log
) -> dict[str, list[Row]]:
    """
    The same MIDI through both models: how closely each follows the curves while notes are held
    and while the pitch moves, and how far apart the two renders sound.
    """
    voices = ("professional", "open")
    found: dict[str, list[dict[str, Any]]] = {voice: [] for voice in voices}
    melodies: list[Row] = []
    for melody in renders.inputs.melodies():
        log(f"Professional against open: {melody}")
        for voice in voices:
            found[voice].append(_followed(renders, melody, voice, quietest[voice]))
        first, second = (
            metrics.log_mel(metrics.level_matched(renders(melody, voice))) for voice in voices
        )
        distance = metrics.spectral_distance(first, second, metrics.in_step(first, second))
        melodies.append(
            {
                "melody": melody,
                "notesMoved": {voice: found[voice][-1]["notesMoved"] for voice in voices},
                "spectralDistanceDb": None if distance is None else round(distance, 2),
            }
        )
    models = [
        {
            "voice": voice,
            "pitchErrorHeldCents": metrics.summary([item["held"] for item in found[voice]]),
            "pitchErrorMovingCents": metrics.summary([item["moving"] for item in found[voice]]),
            "loudnessErrorDb": metrics.summary([item["loudness"] for item in found[voice]]),
        }
        for voice in voices
    ]
    return {"models": models, "melodies": melodies}
