"""Building a dataset from its sources in one pass, the same way every time."""

import json
import shutil
from collections import defaultdict
from dataclasses import dataclass, replace
from pathlib import Path
from typing import Any

import numpy as np
from jsonschema import Draft202012Validator

from trombone_model.data import audio, download, features, splits, statistics
from trombone_model.data.features import SAMPLE_RATE, Audio
from trombone_model.data.sources import Folder, Source
from trombone_model.paths import CONTRACTS, REPOSITORY

# Ignored by git and Docker, so the samples are never committed or baked into an image.
DATA = REPOSITORY / "data"
VOICE_SCHEMA = CONTRACTS / "voice-manifest.schema.json"


@dataclass(frozen=True)
class _Prepared:
    id: str
    source: str
    voice: str
    member: str
    member_sha256: str
    audio: Audio
    note: int | None
    phrase: bool
    articulation: str


def _slug(text: str) -> str:
    kept = ".-"  # pragma: no mutate - letters are kept anyway, so adding any changes nothing
    return "".join(char if char.isalnum() or char in kept else "-" for char in text)


def _prepare(source: Source | Folder, raw: Path, members: list[str]) -> list[_Prepared]:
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
                # find_notes finds exactly as many notes as it is asked for.
                for (a, b), note in zip(spans, take.notes, strict=True)  # pragma: no mutate
            ]
        else:
            pieces = [(stem, audio.trim(recorded), take.notes[0] if take.notes else None)]
        found += [
            _Prepared(
                f"{source.name}/{name}",
                source.name,
                take.voice,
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
    return [
        replace(item, audio=piece)
        # normalise returns one piece for each it is given.
        for item, piece in zip(found, levelled, strict=True)  # pragma: no mutate
    ]


def _checked(voice: str, measured: dict[str, Any]) -> dict[str, Any]:
    fields = {key: value for key, value in measured.items() if key != "examples"}
    validator = Draft202012Validator(json.loads(VOICE_SCHEMA.read_text()))
    errors = [error.message for error in validator.iter_errors({"id": voice, **fields})]
    if errors:
        raise statistics.StatisticsError(f"Breaks the voice manifest contract: {errors[0]}")
    return measured


def _measured(items: dict[str, list[statistics.Item]]) -> dict[str, Any]:
    """Each voice's statistics, from its own files alone."""
    found: dict[str, Any] = {}
    for voice, voiced in sorted(items.items()):
        try:
            found[voice] = _checked(voice, statistics.measure(voiced))
        except statistics.StatisticsError as error:
            raise statistics.StatisticsError(f"{voice}: {error}") from error
    return found


def _members(source: Source | Folder, data: Path) -> tuple[Path, list[str], dict[str, Any]]:
    """Where the source's files are, which of them to use, and how it is described."""
    if isinstance(source, Folder):
        raw = source.folder
        found = sorted(path.relative_to(raw).as_posix() for path in raw.glob(source.members))
        return raw, found, {"folder": shown(raw)}
    archive = download.fetch(source, data / "downloads")
    raw = data / "raw" / source.name
    found = download.extract(source, archive, raw)
    return raw, found, {"url": source.url, "sha256": source.sha256}


def shown(folder: Path) -> str:
    """A folder as a summary records it: from the repository's root when it is inside it."""
    if folder.resolve().is_relative_to(REPOSITORY.resolve()):
        return folder.resolve().relative_to(REPOSITORY.resolve()).as_posix()
    return str(folder)


def build(name: str, sources: tuple[Source | Folder, ...], data: Path = DATA) -> dict[str, Any]:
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
    items: dict[str, list[statistics.Item]] = defaultdict(list)
    totals: dict[str, Any] = {}
    for source in sources:
        raw, found, origin = _members(source, data)
        # Never the test recordings, wherever they are found.
        members = [member for member in found if not splits.held_out(raw / member)]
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
                    "voice": item.voice,
                    "member": item.member,
                    "memberSha256": item.member_sha256,
                    "split": split,
                    "seconds": round(item.audio.size / SAMPLE_RATE, 3),
                    "note": item.note,
                    "articulation": item.articulation,
                }
            )
            items[item.voice].append(
                statistics.Item(table, item.note, item.phrase, item.articulation)
            )
        totals[source.name] = {
            **origin,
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
        "statistics": _measured(items),
        "files": sorted(files, key=lambda file: file["id"]),
    }
    (out / "dataset.json").write_text(json.dumps(summary, indent=2) + "\n")
    return summary
