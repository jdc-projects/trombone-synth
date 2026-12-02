"""Fetching source archives once, refusing any that differ from the files first used."""

import fnmatch
import hashlib
import shutil
import urllib.parse
import zipfile
from collections.abc import Callable
from http import HTTPStatus
from pathlib import Path
from typing import BinaryIO

import httpx

from trombone_model.data.sources import Source

CHUNK = 1 << 20


class ChecksumError(Exception):
    pass


class DownloadError(Exception):
    pass


def https_get(url: str, file: BinaryIO, transport: httpx.BaseTransport | None = None) -> None:
    """Writes what the URL serves into `file`. Only HTTPS: a source can never name a local file."""
    parts = urllib.parse.urlsplit(url)
    if parts.scheme != "https" or not parts.hostname:
        raise DownloadError(f"Only HTTPS downloads are allowed: {url}")
    headers = {"User-Agent": "trombone-synth-data"}
    with (
        httpx.Client(transport=transport, headers=headers, timeout=60) as client,
        client.stream("GET", url) as response,
    ):
        if response.status_code != HTTPStatus.OK:
            raise DownloadError(f"{url} answered {response.status_code}")
        for chunk in response.iter_bytes(CHUNK):
            file.write(chunk)


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as file:
        while chunk := file.read(CHUNK):
            digest.update(chunk)
    return digest.hexdigest()


def fetch(
    source: Source, downloads: Path, get: Callable[[str, BinaryIO], None] = https_get
) -> Path:
    """The source's archive, downloaded unless an intact copy is already there."""
    archive = downloads / f"{source.name}.zip"
    if archive.exists() and sha256(archive) == source.sha256:
        return archive
    downloads.mkdir(parents=True, exist_ok=True)
    partial = archive.with_suffix(".part")
    try:
        with partial.open("wb") as file:
            get(source.url, file)
        actual = sha256(partial)
        if actual != source.sha256:
            raise ChecksumError(f"{source.url} has SHA-256 {actual}, expected {source.sha256}")
    except BaseException:
        partial.unlink(missing_ok=True)
        raise
    partial.replace(archive)
    return archive


def extract(source: Source, archive: Path, raw: Path) -> list[str]:
    """The members the source uses, unpacked under `raw`, in name order."""
    with zipfile.ZipFile(archive) as bundle:
        members = sorted(
            info.filename
            for info in bundle.infolist()
            if not info.is_dir() and fnmatch.fnmatchcase(info.filename, source.members)
        )
        for member in members:
            target = raw / member
            if not target.resolve().is_relative_to(raw.resolve()):
                raise ValueError(f"Archive member outside its folder: {member}")
            target.parent.mkdir(parents=True, exist_ok=True)
            with bundle.open(member) as packed, target.open("wb") as file:
                shutil.copyfileobj(packed, file, CHUNK)
    return members
