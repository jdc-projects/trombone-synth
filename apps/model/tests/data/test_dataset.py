import io
import json
import zipfile
from collections.abc import Callable
from pathlib import Path
from typing import Any

import numpy as np
import pytest
import soundfile as sf

from tests.data.synth import hz, melody, silence, tone
from trombone_model.data import statistics
from trombone_model.data.audio import load
from trombone_model.data.dataset import REPOSITORY, build
from trombone_model.data.download import sha256
from trombone_model.data.features import SAMPLE_RATE, frame_count
from trombone_model.data.sources import Folder, Source, Take
from trombone_model.data.splits import assign
from trombone_model.data.statistics import StatisticsError

RUN = tuple(range(57, 70))
SLURRED = melody([(57, 0.4), (60, 0.4), (62, 0.4)])
TONGUED = melody([(57, 0.4), (None, 0.08), (60, 0.4), (None, 0.08), (62, 0.4)])


def wav(audio: np.ndarray) -> bytes:
    buffer = io.BytesIO()
    sf.write(buffer, audio, SAMPLE_RATE, format="WAV", subtype="PCM_16")
    return buffer.getvalue()


def separate(notes: tuple[int, ...], level: float) -> np.ndarray:
    parts = [silence(0.4)]
    for midi in notes:
        parts += [tone(hz(midi), 0.6, level), silence(0.4)]
    return np.concatenate(parts)


def source(
    downloads: Path, name: str, members: dict[str, np.ndarray], describe: Callable[[str], Take]
) -> Source:
    """A source whose archive is already downloaded intact, so nothing is fetched."""
    path = downloads / f"{name}.zip"
    with zipfile.ZipFile(path, "w") as bundle:
        for member, audio in members.items():
            bundle.writestr(member, wav(np.concatenate([silence(0.3), audio, silence(0.3)])))
    return Source(name, f"https://example.org/{name}.zip", sha256(path), "*.wav", describe)


def make_sources(data: Path) -> tuple[Source, ...]:
    downloads = data / "downloads"
    downloads.mkdir(parents=True)
    runs = {f"run-{level}.wav": separate(RUN, level) for level in (0.1, 0.3, 0.6)}
    runs["recordings/test/never.wav"] = separate(RUN, 0.3)
    singles = {f"single-{index}.wav": separate((60,), 0.2 * index) for index in (1, 2, 3)}
    phrases = {f"legato-{index}.wav": SLURRED for index in (1, 2)}
    phrases |= {f"staccato-{index}.wav": TONGUED for index in (1, 2)}
    return (
        source(
            downloads,
            "runs",
            runs,
            lambda _: Take("professional", RUN, split=True, articulation="normal"),
        ),
        source(
            downloads, "singles", singles, lambda _: Take("professional", (60,), False, "normal")
        ),
        source(
            downloads,
            "phrases",
            phrases,
            lambda member: Take("professional", (), False, member.split("-")[0]),
        ),
    )


@pytest.fixture(scope="module")
def built(
    tmp_path_factory: pytest.TempPathFactory,
) -> tuple[Path, tuple[Source, ...], dict[str, Any]]:
    data = tmp_path_factory.mktemp("data")
    sources = make_sources(data)
    return data, sources, build("tiny", sources, data)


def contents(folder: Path) -> dict[str, bytes]:
    return {str(path.relative_to(folder)): path.read_bytes() for path in folder.rglob("*.*")}


def test_builds_the_same_dataset_every_time(
    built: tuple[Path, tuple[Source, ...], dict[str, Any]],
) -> None:
    data, sources, first = built
    written = contents(data / "tiny")
    assert build("tiny", sources, data) == first
    assert contents(data / "tiny") == written


def test_reports_how_much_audio_each_source_gives(
    built: tuple[Path, tuple[Source, ...], dict[str, Any]],
) -> None:
    runs, singles = built[2]["sources"]["runs"], built[2]["sources"]["singles"]
    # The test recording is neither used nor counted.
    assert (runs["files"], runs["takes"], singles["files"], singles["takes"]) == (3, 39, 3, 3)
    assert runs["recordedSeconds"] == pytest.approx(3 * (1 + 13 * 1.0), abs=0.1)
    # Each 0.6 s note keeps 50 ms either side, and a level frame or two more.
    assert 39 * 0.7 <= runs["preparedSeconds"] <= 39 * 0.76
    assert singles["preparedSeconds"] == pytest.approx(3 * 0.7, abs=0.3)


def test_never_uses_the_test_recordings(
    built: tuple[Path, tuple[Source, ...], dict[str, Any]],
) -> None:
    data, _, summary = built
    assert not [file for file in summary["files"] if "never" in file["member"]]
    assert not list((data / "tiny").rglob("*never*"))


def test_keeps_every_note_of_a_recording_in_one_split(
    built: tuple[Path, tuple[Source, ...], dict[str, Any]],
) -> None:
    files = built[2]["files"]
    ids = [file["id"] for file in files]
    assert len(ids) == len(set(ids)) == 46
    by_recording: dict[str, set[str]] = {}
    for file in files:
        by_recording.setdefault(f"{file['source']}/{file['member']}", set()).add(file["split"])
    assert all(len(found) == 1 for found in by_recording.values())
    assert all(found == {assign(recording)} for recording, found in by_recording.items())
    assert sum(built[2]["splits"].values()) == 46


def test_writes_audio_and_aligned_features_for_every_file(
    built: tuple[Path, tuple[Source, ...], dict[str, Any]],
) -> None:
    data, _, summary = built
    out = data / "tiny"
    saved: dict[str, Any] = json.loads((out / "dataset.json").read_text())
    assert saved == summary
    for file in summary["files"]:
        audio = load(out / "audio" / f"{file['id']}.flac")
        features = np.load(out / "features" / f"{file['id']}.npy")
        assert len(features) == frame_count(len(audio))
        assert file["seconds"] == pytest.approx(len(audio) / SAMPLE_RATE, abs=1e-3)


def test_measures_the_voice_from_its_audio(
    built: tuple[Path, tuple[Source, ...], dict[str, Any]],
) -> None:
    statistics = built[2]["statistics"]["professional"]
    assert (statistics["lowestNote"], statistics["highestNote"]) == (57, 69)
    examples = statistics["examples"]
    assert (examples["notes"], examples["slurred"], examples["tongued"]) == (42, 4, 4)


def test_names_each_note_cut_from_a_file(
    built: tuple[Path, tuple[Source, ...], dict[str, Any]],
) -> None:
    cut = [file for file in built[2]["files"] if file["member"] == "run-0.3.wav"]
    assert [(file["id"], file["note"]) for file in cut] == [
        (f"runs/run-0.3-{midi}", midi) for midi in RUN
    ]


def test_replaces_an_earlier_build(tmp_path: Path) -> None:
    sources = make_sources(tmp_path / "data")
    stale = tmp_path / "data" / "tiny" / "audio" / "gone" / "old.flac"
    stale.parent.mkdir(parents=True)
    stale.write_bytes(b"old")
    build("tiny", sources, tmp_path / "data")
    assert not stale.exists()


def test_refuses_data_where_git_would_see_it(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="may only go under"):
        build("tiny", make_sources(tmp_path / "data"), REPOSITORY / "apps")


def test_refuses_two_files_stored_under_one_name(tmp_path: Path) -> None:
    downloads = tmp_path / "data" / "downloads"
    downloads.mkdir(parents=True)
    clash = {"a b.wav": separate((60,), 0.3), "a-b.wav": separate((60,), 0.3)}
    twice = source(
        downloads, "clash", clash, lambda _: Take("professional", (60,), False, "normal")
    )
    with pytest.raises(ValueError, match="same name"):
        build("tiny", (twice,), tmp_path / "data")


def test_refuses_statistics_that_break_the_contract(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    built: tuple[Path, tuple[Source, ...], dict[str, Any]],
) -> None:
    broken = {**built[2]["statistics"]["professional"], "silenceDb": -500}

    def measure(items: list[statistics.Item]) -> dict[str, Any]:
        return broken

    monkeypatch.setattr(statistics, "measure", measure)
    with pytest.raises(StatisticsError, match="contract"):
        build("tiny", make_sources(tmp_path / "data"), tmp_path / "data")


def test_builds_committed_recordings_by_voice_without_the_test_tunes(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    folder = tmp_path / "recordings"
    takes = {"cup/cup_run.wav": 0.2, "open/open_run.wav": 0.4, "test/cup_tune.wav": 0.3}
    for member, level in takes.items():
        (folder / member).parent.mkdir(parents=True, exist_ok=True)
        sf.write(folder / member, separate(RUN, level), SAMPLE_RATE)
    source = Folder(
        "mine", folder, "*/*.wav", lambda member: Take(member.split("/")[0], RUN, True, "normal")
    )
    measured: dict[str, int] = {}

    def measure(items: list[statistics.Item]) -> dict[str, Any]:
        measured[f"call {len(measured)}"] = len(items)
        return {"examples": {}}

    def unchecked(_voice: str, found: dict[str, Any]) -> dict[str, Any]:
        return found

    monkeypatch.setattr(statistics, "measure", measure)
    monkeypatch.setattr("trombone_model.data.dataset._checked", unchecked)
    summary = build("mine", (source,), tmp_path / "data")
    assert summary["sources"]["mine"]["folder"] == str(folder)
    assert {file["voice"] for file in summary["files"]} == {"cup", "open"}
    assert not [file for file in summary["files"] if "test" in file["member"]]
    # Each voice is measured from its own notes alone.
    assert sorted(summary["statistics"]) == ["cup", "open"]
    assert list(measured.values()) == [len(RUN), len(RUN)]
    # One gain for the whole folder: the quieter voice stays quieter.
    peaks = {
        file["voice"]: float(
            np.abs(load(tmp_path / "data/mine/audio" / f"{file['id']}.flac")).max()
        )
        for file in summary["files"]
    }
    assert peaks["cup"] == pytest.approx(peaks["open"] / 2, rel=0.01)
