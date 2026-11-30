import io
import json
import zipfile
from pathlib import Path
from typing import Any

import numpy as np
import pytest
import soundfile as sf

from tests.data.synth import hz, silence, tone
from trombone_model.data.audio import load
from trombone_model.data.dataset import build
from trombone_model.data.download import sha256
from trombone_model.data.features import SAMPLE_RATE, frame_count
from trombone_model.data.sources import Source, Take
from trombone_model.data.splits import assign

RUN = (57, 58, 59)


def wav(audio: np.ndarray) -> bytes:
    buffer = io.BytesIO()
    sf.write(buffer, audio, SAMPLE_RATE, format="WAV", subtype="PCM_16")
    return buffer.getvalue()


def separate(notes: tuple[int, ...], level: float) -> np.ndarray:
    parts = [silence(0.4)]
    for midi in notes:
        parts += [tone(hz(midi), 0.6, level), silence(0.4)]
    return np.concatenate(parts)


def source(downloads: Path, name: str, members: dict[str, np.ndarray], take: Take) -> Source:
    """A source whose archive is already downloaded intact, so nothing is fetched."""
    path = downloads / f"{name}.zip"
    with zipfile.ZipFile(path, "w") as bundle:
        for member, audio in members.items():
            bundle.writestr(member, wav(audio))
    url = f"https://example.org/{name}.zip"
    return Source(name, url, sha256(path), "*.wav", lambda _: take)


@pytest.fixture
def sources(tmp_path: Path) -> tuple[Source, ...]:
    archives = tmp_path / "data" / "downloads"
    archives.mkdir(parents=True)
    runs = {f"run-{level}.wav": separate(RUN, level) for level in (0.1, 0.3, 0.6)}
    runs["recordings/test/never.wav"] = separate(RUN, 0.3)
    singles = {f"single-{index}.wav": separate((60,), 0.2 * index) for index in (1, 2, 3)}
    return (
        source(archives, "runs", runs, Take(RUN, split=True, articulation="normal")),
        source(archives, "singles", singles, Take((60,), split=False, articulation="normal")),
    )


def contents(folder: Path) -> dict[str, bytes]:
    return {str(path.relative_to(folder)): path.read_bytes() for path in folder.rglob("*.*")}


def test_builds_the_same_dataset_every_time(tmp_path: Path, sources: tuple[Source, ...]) -> None:
    first = build("tiny", sources, tmp_path / "data")
    written = contents(tmp_path / "data" / "tiny")
    second = build("tiny", sources, tmp_path / "data")
    assert second == first
    assert contents(tmp_path / "data" / "tiny") == written


def test_reports_how_much_audio_each_source_gives(
    tmp_path: Path, sources: tuple[Source, ...]
) -> None:
    summary = build("tiny", sources, tmp_path / "data")
    runs, singles = summary["sources"]["runs"], summary["sources"]["singles"]
    # The test recording is neither used nor counted.
    assert (runs["files"], runs["takes"], singles["files"], singles["takes"]) == (3, 9, 3, 3)
    assert runs["recordedSeconds"] == pytest.approx(3 * 3.4, abs=0.1)
    assert runs["preparedSeconds"] == pytest.approx(9 * 0.7, abs=0.3)
    assert singles["preparedSeconds"] == pytest.approx(3 * 0.7, abs=0.3)


def test_never_uses_the_test_recordings(tmp_path: Path, sources: tuple[Source, ...]) -> None:
    summary = build("tiny", sources, tmp_path / "data")
    assert not [file for file in summary["files"] if "never" in file["member"]]
    assert not list((tmp_path / "data" / "tiny").rglob("*never*"))


def test_puts_each_file_in_one_split(tmp_path: Path, sources: tuple[Source, ...]) -> None:
    summary = build("tiny", sources, tmp_path / "data")
    ids = [file["id"] for file in summary["files"]]
    assert len(ids) == len(set(ids)) == 12
    assert all(file["split"] == assign(file["id"]) for file in summary["files"])
    assert sum(summary["splits"].values()) == 12


def test_writes_audio_and_aligned_features_for_every_file(
    tmp_path: Path, sources: tuple[Source, ...]
) -> None:
    out = tmp_path / "data" / "tiny"
    summary = build("tiny", sources, tmp_path / "data")
    saved: dict[str, Any] = json.loads((out / "dataset.json").read_text())
    assert saved == summary
    for file in summary["files"]:
        audio = load(out / "audio" / f"{file['id']}.flac")
        features = np.load(out / "features" / f"{file['id']}.npy")
        assert len(features) == frame_count(len(audio))
        assert file["seconds"] == pytest.approx(len(audio) / SAMPLE_RATE, abs=1e-3)
    statistics = summary["statistics"]
    assert (statistics["lowestNote"], statistics["highestNote"]) == (57, 60)
    assert statistics["examples"]["notes"] == 12


def test_names_each_note_cut_from_a_file(tmp_path: Path, sources: tuple[Source, ...]) -> None:
    summary = build("tiny", sources, tmp_path / "data")
    cut = [file for file in summary["files"] if file["member"] == "run-0.3.wav"]
    assert [(file["id"], file["note"]) for file in cut] == [
        (f"runs/run-0.3-{midi}", midi) for midi in RUN
    ]


def test_replaces_an_earlier_build(tmp_path: Path, sources: tuple[Source, ...]) -> None:
    stale = tmp_path / "data" / "tiny" / "audio" / "gone" / "old.flac"
    stale.parent.mkdir(parents=True)
    stale.write_bytes(b"old")
    build("tiny", sources, tmp_path / "data")
    assert not stale.exists()
