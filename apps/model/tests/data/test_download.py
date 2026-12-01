import io
import zipfile
from dataclasses import replace
from pathlib import Path
from typing import BinaryIO
from urllib.request import url2pathname

import httpx
import pytest

from trombone_model.data.download import (
    ChecksumError,
    DownloadError,
    extract,
    fetch,
    https_get,
    sha256,
)
from trombone_model.data.sources import Source, Take


def local(url: str, file: BinaryIO) -> None:
    file.write(Path(url2pathname(url.removeprefix("file://"))).read_bytes())


def archive(path: Path, members: dict[str, bytes]) -> Path:
    with zipfile.ZipFile(path, "w") as bundle:
        for name, content in members.items():
            bundle.writestr(name, content)
    return path


def source(path: Path, members: str = "*.wav") -> Source:
    return Source(
        name="tiny",
        url=path.as_uri(),
        sha256=sha256(path),
        members=members,
        describe=lambda _: Take("professional", (), False, "normal"),
    )


def test_downloads_and_verifies_an_archive(tmp_path: Path) -> None:
    original = archive(tmp_path / "original.zip", {"a.wav": b"a"})
    fetched = fetch(source(original), tmp_path / "downloads", local)
    assert fetched.read_bytes() == original.read_bytes()


def test_keeps_an_intact_download(tmp_path: Path) -> None:
    original = archive(tmp_path / "original.zip", {"a.wav": b"a"})
    tiny = source(original)
    fetch(tiny, tmp_path / "downloads", local)
    original.unlink()
    assert fetch(tiny, tmp_path / "downloads", local).exists()


def test_downloads_again_over_a_damaged_copy(tmp_path: Path) -> None:
    original = archive(tmp_path / "original.zip", {"a.wav": b"a"})
    (tmp_path / "downloads").mkdir()
    (tmp_path / "downloads" / "tiny.zip").write_bytes(b"damaged")
    assert (
        fetch(source(original), tmp_path / "downloads", local).read_bytes() == original.read_bytes()
    )


def test_refuses_an_archive_that_has_changed(tmp_path: Path) -> None:
    original = archive(tmp_path / "original.zip", {"a.wav": b"a"})
    changed = replace(source(original), sha256="0" * 64)
    with pytest.raises(ChecksumError, match="expected 0000"):
        fetch(changed, tmp_path / "downloads", local)
    assert list((tmp_path / "downloads").iterdir()) == []


def test_unpacks_only_the_members_used(tmp_path: Path) -> None:
    original = archive(
        tmp_path / "original.zip",
        {"Brass/trombone/b.mp3": b"b", "Brass/trombone/a.mp3": b"a", "Brass/tuba/c.mp3": b"c"},
    )
    used = source(original, "Brass/trombone/*.mp3")
    assert extract(used, original, tmp_path / "raw") == [
        "Brass/trombone/a.mp3",
        "Brass/trombone/b.mp3",
    ]
    assert (tmp_path / "raw" / "Brass/trombone/a.mp3").read_bytes() == b"a"
    assert not (tmp_path / "raw" / "Brass/tuba").exists()


def test_refuses_members_that_escape_their_folder(tmp_path: Path) -> None:
    original = archive(tmp_path / "original.zip", {"../escape.wav": b"x"})
    with pytest.raises(ValueError, match="outside"):
        extract(source(original, "*.wav"), original, tmp_path / "raw")
    assert not (tmp_path / "escape.wav").exists()


def test_leaves_nothing_behind_when_a_download_fails(tmp_path: Path) -> None:
    def failing(url: str, file: BinaryIO) -> None:
        file.write(b"half")
        raise DownloadError(url)

    original = archive(tmp_path / "original.zip", {"a.wav": b"a"})
    with pytest.raises(DownloadError):
        fetch(source(original), tmp_path / "downloads", failing)
    assert list((tmp_path / "downloads").iterdir()) == []


def serving(status: int, asked: list[httpx.Request]) -> httpx.MockTransport:
    def answer(request: httpx.Request) -> httpx.Response:
        asked.append(request)
        return httpx.Response(status, content=b"archive")

    return httpx.MockTransport(answer)


def test_gets_a_file_over_https() -> None:
    file = io.BytesIO()
    asked: list[httpx.Request] = []
    https_get("https://example.org/sound%20files/a.zip?v=1", file, serving(200, asked))
    assert file.getvalue() == b"archive"
    assert str(asked[0].url) == "https://example.org/sound%20files/a.zip?v=1"
    assert asked[0].headers["User-Agent"] == "trombone-synth-data"


def test_refuses_an_error_from_the_server() -> None:
    with pytest.raises(DownloadError, match="404"):
        https_get("https://example.org/a.zip", io.BytesIO(), serving(404, []))


@pytest.mark.parametrize("url", ["file:///etc/passwd", "http://example.org/a.zip", "https:///a"])
def test_downloads_only_over_https(url: str) -> None:
    with pytest.raises(DownloadError, match="Only HTTPS"):
        https_get(url, io.BytesIO())
