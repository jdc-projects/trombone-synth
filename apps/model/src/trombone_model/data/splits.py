"""Which files train and which validate, and the hash that names the dataset."""

import hashlib
import json
from collections.abc import Iterable
from pathlib import Path
from typing import Literal

type Split = Literal["train", "validation"]

VALIDATION_SHARE = 0.1


def held_out(path: Path) -> bool:
    """Anything under `recordings/test/` is kept for evaluation only."""
    return any(
        folder.name == "test" and folder.parent.name == "recordings" for folder in path.parents
    )


def assign(file_id: str) -> Split:
    """
    Decided by each file's own id, so the split never depends on which other files exist and
    adding one moves no other.
    """
    draw = int.from_bytes(hashlib.sha256(file_id.encode()).digest()[:8]) / 2**64
    # A draw lands exactly on the share once in 2^64 files, so either comparison will do.
    return "validation" if draw < VALIDATION_SHARE else "train"  # pragma: no mutate


def data_hash(files: Iterable[tuple[str, str, Split]]) -> str:
    """Over each file's id, the SHA-256 of the input it came from, and its split, in any order."""
    lines = sorted(json.dumps(list(file)) for file in files)
    return hashlib.sha256("\n".join(lines).encode()).hexdigest()
