"""Settings for every test session."""

import os
import shutil
import tempfile
from pathlib import Path

import pytest

# Mutation testing runs many pytest sessions at once from a copy in `mutants/`. Sharing one temp
# root, each session's tidying of old temp folders races the others, so there each session gets a
# root of its own, removed when it ends.
_MUTATING = "mutants" in Path(__file__).parts
_ROOT = "PYTEST_DEBUG_TEMPROOT"


def pytest_configure(config: pytest.Config) -> None:
    if _MUTATING:
        config.stash[_root] = os.environ.get(_ROOT)
        os.environ[_ROOT] = tempfile.mkdtemp(prefix="mutmut-")


def pytest_unconfigure(config: pytest.Config) -> None:
    if _MUTATING:
        shutil.rmtree(os.environ[_ROOT], ignore_errors=True)
        previous = config.stash.get(_root, None)
        if previous is None:
            os.environ.pop(_ROOT, None)
        else:
            os.environ[_ROOT] = previous


_root = pytest.StashKey[str | None]()
