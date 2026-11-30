"""Building a dataset from its sources in one pass, the same way every time."""

import json
import shutil
from dataclasses import dataclass, replace
from pathlib import Path
from typing import Any

import numpy as np
from jsonschema import Draft202012Validator

from trombone_model.data import audio, download, features, splits, statistics
from trombone_model.data.features import SAMPLE_RATE, Audio
from trombone_model.data.sources import Source

REPOSITORY = Path(__file__).parents[5]
# Ignored by git and Docker, so the samples are never committed or baked into an image.
DATA = REPOSITORY / "data"
VOICE_SCHEMA = REPOSITORY / "packages/contracts/generated/voice-manifest.schema.json"


@dataclass(frozen=True)
class _Prepared:
    id: str
    source: str
    member: str
    member_sha256: str
    audio: Audio
    note: int | None
    phrase: bool
    articulation: str


def _slug(text: str) -> str:
    return "".join(char if char.isalnum() or char in ".-" else "-" for char in text)


def _prepare(source: Source, raw: Path, members: list[str]) -> list[_Prepared]:
    """Every take from one source, cut or trimmed, with one gain for the whole source."""
    found: list[_Prepared] = []
    for member in members:
        path = raw / member
        take = source.describe(member)
        recorded = audio.load(path)
        digest = download.sha256(path)
        stem = _slug(Path(member).stem)
        if take.split:
            spans = audio.find_notes(recorded, len(take.notes))
            pieces = [
                (f"{stem}-{note}", recorded[a:b], note)
                for (a, b), note in zip(spans, take.notes, strict=True)
            ]
        else:
            pieces = [(stem, audio.trim(recorded), take.notes[0] if take.notes else None)]
        found += [
            _Prepared(
                f"{source.name}/{name}",
                source.name,
                member,
                digest,
                piece,
                note,
                not take.notes,
                take.articulation,
            )
            for name, piece, note in pieces
        ]
    ids = [item.id for item in found]
    if len(set(ids)) < len(ids):
        raise ValueError(f"Two files of {source.name} would be stored under the same name")
    levelled = audio.normalise([item.audio for item in found])
    return [replace(item, audio=piece) for item, piece in zip(found, levelled, strict=True)]


def _checked(measured: dict[str, Any]) -> dict[str, Any]:
    voice = {key: value for key, value in measured.items() if key != "examples"}
    validator = Draft202012Validator(json.loads(VOICE_SCHEMA.read_text()))
    errors = [error.message for error in validator.iter_errors({"id": "professional", **voice})]
    if errors:
        raise statistics.StatisticsError(f"Breaks the voice manifest contract: {errors[0]}")
    return measured


def build(name: str, sources: tuple[Source, ...], data: Path = DATA) -> dict[str, Any]:
    """
    Downloads, prepares and measures every source into `data/<name>/`, replacing what was there,
    and returns the summary also written to its `dataset.json`.
    """
    inside = data.resolve().is_relative_to(REPOSITORY.resolve())
    if inside and not data.resolve().is_relative_to(DATA.resolve()):
        raise ValueError(f"Inside the repository, data may only go under {DATA}")
    out = data / name
    if out.exists():
        shutil.rmtree(out)
    files: list[dict[str, Any]] = []
    items: list[statistics.Item] = []
    totals: dict[str, Any] = {}
    for source in sources:
        archive = download.fetch(source, data / "downloads")
        raw = data / "raw" / source.name
        members = [
            member
            for member in download.extract(source, archive, raw)
            if not splits.held_out(raw / member)
        ]
        recorded = sum(audio.duration(raw / member) for member in members)
        prepared = _prepare(source, raw, members)
        for item in prepared:
            audio_path = out / "audio" / f"{item.id}.flac"
            audio.save(audio_path, item.audio)
            # Measured from the stored file, exactly as training will read it.
            table = features.extract(audio.load(audio_path))
            feature_path = out / "features" / f"{item.id}.npy"
            feature_path.parent.mkdir(parents=True, exist_ok=True)
            np.save(feature_path, table)
            # By recording: the notes cut from one file train or validate together.
            split = splits.assign(f"{item.source}/{item.member}")
            files.append(
                {
                    "id": item.id,
                    "source": item.source,
                    "member": item.member,
                    "memberSha256": item.member_sha256,
                    "split": split,
                    "seconds": round(item.audio.size / SAMPLE_RATE, 3),
                    "note": item.note,
                    "articulation": item.articulation,
                }
            )
            items.append(statistics.Item(table, item.note, item.phrase, item.articulation))
        totals[source.name] = {
            "url": source.url,
            "sha256": source.sha256,
            "files": len(members),
            "takes": len(prepared),
            "recordedSeconds": round(recorded, 1),
            "preparedSeconds": round(sum(item.audio.size for item in prepared) / SAMPLE_RATE, 1),
        }

    summary: dict[str, Any] = {
        "dataset": name,
        "dataHash": splits.data_hash(
            (file["id"], file["memberSha256"], file["split"]) for file in files
        ),
        "sampleRate": SAMPLE_RATE,
        "frameRate": features.FRAME_RATE,
        "pitchTracker": features.TRACKER,
        "sources": totals,
        "splits": {
            split: sum(file["split"] == split for file in files)
            for split in ("train", "validation")
        },
        "statistics": _checked(statistics.measure(items)),
        "files": sorted(files, key=lambda file: file["id"]),
    }
    (out / "dataset.json").write_text(json.dumps(summary, indent=2) + "\n")
    return summary
