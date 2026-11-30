from pathlib import Path

import numpy as np
import pytest

from tests import tiny
from trombone_model.data.features import FLOOR_DB, HOP
from trombone_model.training import excerpts


@pytest.fixture(scope="module")
def folder(tmp_path_factory: pytest.TempPathFactory) -> Path:
    return tiny.dataset(tmp_path_factory.mktemp("data"))


def test_loads_each_split_separately(folder: Path) -> None:
    train = excerpts.load(folder, "train", ("professional",))
    validation = excerpts.load(folder, "validation", ("professional",))
    assert [take.id for take in train] == ["a/220", "a/330"]
    assert [take.id for take in validation] == ["b/262"]
    assert all(len(take.f0_hz) == len(take.audio) // HOP + 1 for take in train)


def test_samples_aligned_excerpts(folder: Path) -> None:
    takes = excerpts.load(folder, "train", ("professional",))
    count = excerpts.frames(0.1)
    batch = excerpts.sample(takes, count, 8, np.random.default_rng(0))
    assert batch.audio.shape == (8, HOP * (count - 1))
    assert batch.f0_hz.shape == batch.loudness_db.shape == (8, count)
    assert batch.voice.tolist() == [0] * 8


def test_an_excerpt_starts_where_its_frames_do(folder: Path) -> None:
    take = excerpts.load(folder, "train", ("professional",))[0]
    sound, f0, loudness = excerpts._window(take, 10, 5)  # pyright: ignore[reportPrivateUsage]
    np.testing.assert_array_equal(sound, take.audio[10 * HOP : 14 * HOP])
    np.testing.assert_array_equal(f0, take.f0_hz[10:15])
    np.testing.assert_array_equal(loudness, take.loudness_db[10:15])


def test_pads_past_the_end_with_silence(folder: Path) -> None:
    take = excerpts.load(folder, "train", ("professional",))[0]
    end = len(take.f0_hz) - 2
    sound, f0, loudness = excerpts._window(take, end, 6)  # pyright: ignore[reportPrivateUsage]
    assert len(sound) == 5 * HOP
    assert (sound[2 * HOP :] == 0).all()
    assert (f0[2:] == take.f0_hz[-1]).all()
    assert (loudness[2:] == FLOOR_DB).all()


def test_tiles_every_frame_for_validation(folder: Path) -> None:
    takes = excerpts.load(folder, "validation", ("professional",))
    count = excerpts.frames(0.1)
    batches = excerpts.tile(takes, count, 4)
    excerpt_total = sum(len(batch.voice) for batch in batches)
    assert excerpt_total * (count - 1) >= len(takes[0].f0_hz) - 1
    assert excerpts.tile(takes, count, 4)[0].audio.equal(batches[0].audio)


def test_refuses_files_without_a_voice_for_a_model_of_several(folder: Path) -> None:
    with pytest.raises(ValueError, match="has no voice"):
        excerpts.load(folder, "train", ("open", "cup"))
