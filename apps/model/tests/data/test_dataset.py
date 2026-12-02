import io
import json
import zipfile
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any, Literal

import numpy as np
import pytest
import soundfile as sf

from tests.data.synth import hz, melody, quick_pitch, silence, tone
from trombone_model.data import download, features, statistics
from trombone_model.data.audio import PEAK, load
from trombone_model.data.dataset import build, shown
from trombone_model.data.download import sha256
from trombone_model.data.features import SAMPLE_RATE, frame_count
from trombone_model.data.sources import Folder, Source, Take
from trombone_model.data.splits import assign, data_hash
from trombone_model.data.statistics import StatisticsError
from trombone_model.paths import REPOSITORY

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


def _scope(fixture_name: str, config: pytest.Config) -> Literal["function", "module"]:
    """
    Built once a module, except under mutation testing, which runs from a copy in `mutants/`: it
    credits a test only with the code the test itself runs, so there each test builds its own.
    """
    return "function" if "mutants" in Path(__file__).parts else "module"


@pytest.fixture(autouse=True)
def quick_tracker(request: pytest.FixtureRequest) -> Iterator[None]:
    """
    These tests are about how takes are cut, stored, split and summarised, so they track pitch
    with a quick stand-in; the real tracker has its own tests, and one build here uses it.
    """
    with pytest.MonkeyPatch.context() as patch:
        if not request.node.get_closest_marker("real_tracker"):
            patch.setattr(features, "pitch", quick_pitch)
        yield


@pytest.fixture(scope=_scope)
def built(
    tmp_path_factory: pytest.TempPathFactory,
) -> Iterator[tuple[Path, tuple[Source, ...], dict[str, Any]]]:
    data = tmp_path_factory.mktemp("data")
    sources = make_sources(data)
    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(features, "pitch", quick_pitch)
        yield data, sources, build("tiny", sources, data)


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


def test_describes_the_dataset_in_full(
    built: tuple[Path, tuple[Source, ...], dict[str, Any]],
) -> None:
    data, _, summary = built
    out = data / "tiny"
    assert sorted(path.name for path in data.iterdir()) == ["downloads", "raw", "tiny"]
    assert sorted(path.name for path in out.iterdir()) == ["audio", "dataset.json", "features"]
    assert (out / "dataset.json").read_text() == json.dumps(summary, indent=2) + "\n"
    assert list(summary) == [
        "dataset",
        "dataHash",
        "sampleRate",
        "frameRate",
        "pitchTracker",
        "sources",
        "splits",
        "statistics",
        "files",
    ]
    assert (summary["dataset"], summary["sampleRate"], summary["frameRate"]) == (
        "tiny",
        SAMPLE_RATE,
        features.FRAME_RATE,
    )
    assert summary["pitchTracker"] == features.TRACKER
    files = summary["files"]
    assert summary["dataHash"] == data_hash(
        (file["id"], file["memberSha256"], file["split"]) for file in files
    )
    assert summary["splits"] == {
        split: len([file for file in files if file["split"] == split])
        for split in ("train", "validation")
    }


def test_describes_each_source_and_where_it_came_from(
    built: tuple[Path, tuple[Source, ...], dict[str, Any]],
) -> None:
    data, sources, summary = built
    for source in sources:
        raw = data / "raw" / source.name
        members = sorted(
            path for path in raw.rglob("*.wav") if "recordings/test" not in path.as_posix()
        )
        stored = [file for file in summary["files"] if file["source"] == source.name]
        prepared = sum(len(load(data / "tiny/audio" / f"{file['id']}.flac")) for file in stored)
        assert summary["sources"][source.name] == {
            "url": source.url,
            "sha256": source.sha256,
            "files": len(members),
            "takes": len(stored),
            "recordedSeconds": round(sum(sf.info(path).duration for path in members), 1),
            "preparedSeconds": round(prepared / SAMPLE_RATE, 1),
        }


def test_describes_each_file_and_stores_its_features(
    built: tuple[Path, tuple[Source, ...], dict[str, Any]],
) -> None:
    data, _, summary = built
    for file in summary["files"]:
        assert list(file) == [
            "id",
            "source",
            "voice",
            "member",
            "memberSha256",
            "split",
            "seconds",
            "note",
            "articulation",
        ]
        assert file["id"].split("/")[0] == file["source"]
        assert file["memberSha256"] == sha256(data / "raw" / file["source"] / file["member"])
        stored = load(data / "tiny/audio" / f"{file['id']}.flac")
        assert file["seconds"] == round(len(stored) / SAMPLE_RATE, 3)
    first = summary["files"][0]["id"]
    table = np.load(data / "tiny/features" / f"{first}.npy")
    expected = features.extract(load(data / "tiny/audio" / f"{first}.flac"))
    assert np.array_equal(table, expected)


def test_keeps_each_take_s_note_and_articulation(
    built: tuple[Path, tuple[Source, ...], dict[str, Any]],
) -> None:
    files = {file["id"]: file for file in built[2]["files"]}
    assert [files[f"singles/single-{index}"]["note"] for index in (1, 2, 3)] == [60, 60, 60]
    phrases = [file for file in files.values() if file["source"] == "phrases"]
    assert {(file["note"], file["articulation"]) for file in phrases} == {
        (None, "legato"),
        (None, "staccato"),
    }


def test_brings_each_source_s_loudest_peak_to_the_same_level(
    built: tuple[Path, tuple[Source, ...], dict[str, Any]],
) -> None:
    data, sources, summary = built
    for source in sources:
        peak = max(
            float(np.abs(load(data / "tiny/audio" / f"{file['id']}.flac")).max())
            for file in summary["files"]
            if file["source"] == source.name
        )
        assert peak == pytest.approx(PEAK, rel=1e-3)


def test_shows_a_folder_from_the_repository_s_root_when_inside_it(tmp_path: Path) -> None:
    assert shown(REPOSITORY / "recordings") == "recordings"
    assert shown(tmp_path) == str(tmp_path)


def test_names_files_safely_but_keeps_dots_and_dashes(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    downloads = tmp_path / "data" / "downloads"
    downloads.mkdir(parents=True)
    odd = source(
        downloads,
        "odd",
        {"a b+c.d-e.wav": separate((60,), 0.3)},
        lambda _: Take("professional", (60,), False, "normal"),
    )

    def unmeasured(_items: list[statistics.Item]) -> dict[str, Any]:
        return {"examples": {}}

    def unchecked(_voice: str, found: dict[str, Any]) -> dict[str, Any]:
        return found

    monkeypatch.setattr(statistics, "measure", unmeasured)
    monkeypatch.setattr("trombone_model.data.dataset._checked", unchecked)
    summary = build("odd", (odd,), tmp_path / "data")
    assert [file["id"] for file in summary["files"]] == ["odd/a-b-c.d-e"]


def _unmeasured(monkeypatch: pytest.MonkeyPatch) -> None:
    """Statistics need a whole range of notes; these tests build from a take or two."""

    def measure(_items: list[statistics.Item]) -> dict[str, Any]:
        return {"examples": {}}

    def unchecked(_voice: str, found: dict[str, Any]) -> dict[str, Any]:
        return found

    monkeypatch.setattr(statistics, "measure", measure)
    monkeypatch.setattr("trombone_model.data.dataset._checked", unchecked)


def test_records_seconds_to_the_millisecond(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    # A take that sounds to the very end of its file is as long as the file, to the sample.
    folder = tmp_path / "recordings"
    folder.mkdir()
    sf.write(
        folder / "cut.wav", np.concatenate([silence(0.3), tone(hz(60), 0.5)[:-7]]), SAMPLE_RATE
    )
    source = Folder("cut", folder, "*.wav", lambda _: Take("open", (60,), False, "normal"))
    _unmeasured(monkeypatch)

    summary = build("cut", (source,), tmp_path / "data")

    stored = load(tmp_path / "data/cut/audio/cut/cut.flac")
    assert len(stored) % (SAMPLE_RATE // 1000)
    assert summary["files"][0]["seconds"] == round(len(stored) / SAMPLE_RATE, 3)


def test_downloads_into_the_data_folder_s_downloads(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    sources = make_sources(tmp_path / "data")
    fetched: list[Path] = []
    fetch = download.fetch

    def recorded(source: Source, folder: Path) -> Path:
        fetched.append(folder)
        return fetch(source, folder)

    monkeypatch.setattr(download, "fetch", recorded)
    _unmeasured(monkeypatch)
    build("tiny", sources[1:2], tmp_path / "data")
    # Compared as text: a case-insensitive disk would take DOWNLOADS for downloads.
    assert [str(folder) for folder in fetched] == [str(tmp_path / "data" / "downloads")]


@pytest.mark.real_tracker
def test_measures_the_voice_with_the_real_pitch_tracker(tmp_path: Path) -> None:
    summary = build("tiny", make_sources(tmp_path / "data"), tmp_path / "data")
    statistics = summary["statistics"]["professional"]
    assert (statistics["lowestNote"], statistics["highestNote"]) == (57, 69)
    examples = statistics["examples"]
    assert (examples["notes"], examples["slurred"], examples["tongued"]) == (42, 4, 4)
