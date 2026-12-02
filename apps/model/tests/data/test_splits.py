import hashlib
from pathlib import Path

import pytest

from trombone_model.data.splits import VALIDATION_SHARE, Split, assign, data_hash, held_out


def test_assigns_each_file_the_same_split_every_time() -> None:
    ids = [f"source/take-{index}" for index in range(2000)]
    assert [assign(file_id) for file_id in ids] == [assign(file_id) for file_id in ids]


def test_validates_on_about_a_tenth_of_the_files() -> None:
    share = sum(assign(f"source/take-{index}") == "validation" for index in range(10_000)) / 10_000
    assert share == pytest.approx(VALIDATION_SHARE, abs=0.01)


@pytest.mark.parametrize(
    ("path", "kept_out"),
    [
        ("recordings/test/open_01_lyrical.flac", True),
        ("/repo/recordings/test/sub/cup_02_rhythmic.flac", True),
        ("recordings/open/open_01_scales.flac", False),
        ("data/raw/test/take.flac", False),
        ("recordings/testing/take.flac", False),
    ],
)
def test_keeps_the_test_recordings_out(path: str, kept_out: bool) -> None:
    assert held_out(Path(path)) is kept_out


FILES: list[tuple[str, str, Split]] = [
    ("a/1", "aa", "train"),
    ("a/2", "bb", "validation"),
    ("b/1", "cc", "train"),
]


def test_the_hash_ignores_order() -> None:
    assert data_hash(FILES) == data_hash(reversed(FILES))


@pytest.mark.parametrize(
    "changed",
    [
        [("a/1", "aa", "validation"), *FILES[1:]],
        [("a/1", "ab", "train"), *FILES[1:]],
        [("a/3", "aa", "train"), *FILES[1:]],
        FILES[1:],
    ],
)
def test_the_hash_changes_with_any_file_its_input_or_its_split(
    changed: list[tuple[str, str, Split]],
) -> None:
    assert data_hash(changed) != data_hash(FILES)


def test_the_hash_is_of_each_file_on_its_own_line() -> None:
    # Pinned: the hash names every dataset and model release, so changing how it is made would
    # rename them all.
    files: list[tuple[str, str, Split]] = [("a", "1", "train"), ("b", "2", "validation")]
    lines = b'["a", "1", "train"]\n["b", "2", "validation"]'
    assert data_hash(files) == hashlib.sha256(lines).hexdigest()
