from pathlib import Path

import numpy as np
import pytest
import soundfile as sf

from trombone_model.paths import REPOSITORY

RECORDINGS = REPOSITORY / "recordings"
FILES = sorted(RECORDINGS.glob("*/*.flac"))

# Near full scale, a recording has probably clipped on the way in.
CLIPPING = 10 ** (-1 / 20)


def test_finds_the_recordings() -> None:
    assert FILES


@pytest.mark.parametrize("path", FILES, ids=lambda path: path.name)
def test_nothing_clips(path: Path) -> None:
    data, _ = sf.read(path, dtype="float64")
    assert np.abs(data).max() < CLIPPING
