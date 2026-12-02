"""Where the repository's files are, wherever this package runs from."""

from pathlib import Path


def _repository() -> Path:
    """
    The nearest folder above this file that holds the shared contracts: the repository, in a
    checkout and in the worker image (`/repo`), and also from a copy of the package in a subfolder,
    as mutation testing makes.
    """
    for folder in Path(__file__).resolve().parents:
        if (folder / "packages/contracts").is_dir():
            return folder
    raise RuntimeError(f"No repository with packages/contracts above {__file__}")


REPOSITORY = _repository()
MODEL = REPOSITORY / "apps/model"
CONTRACTS = REPOSITORY / "packages/contracts/generated"
