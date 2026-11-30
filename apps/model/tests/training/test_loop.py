import time
from pathlib import Path

import numpy as np
import pytest
import torch

from tests import tiny
from trombone_model.training import excerpts, loop
from trombone_model.training.excerpts import Take


@pytest.fixture(scope="module")
def takes(tmp_path_factory: pytest.TempPathFactory) -> tuple[list[Take], list[Take]]:
    folder = tiny.dataset(tmp_path_factory.mktemp("data"))
    return (
        excerpts.load(folder, "train", ("professional",)),
        excerpts.load(folder, "validation", ("professional",)),
    )


def quiet(_: str) -> None:
    pass


def test_overfits_a_single_short_note(tmp_path: Path, takes: tuple[list[Take], list[Take]]) -> None:
    note = takes[0][:1]
    config = tiny.config(steps=150, validate_every=150, log_every=10, checkpoint_every=1000)
    _, progress = loop.train(config, note, note, tmp_path / "checkpoint.pt", log=quiet)
    losses = [record["trainLoss"] for record in progress.history if "trainLoss" in record]
    assert np.mean(losses[-3:]) < 0.5 * losses[0]
    assert progress.history[-1]["validationLoss"] < 0.5 * losses[0]


def test_resuming_continues_exactly_where_it_stopped(
    tmp_path: Path, takes: tuple[list[Take], list[Take]]
) -> None:
    train, validation = takes
    config = tiny.config(steps=4)
    whole, _ = loop.train(config, train, validation, tmp_path / "whole.pt", log=quiet)

    class Interrupted(Exception):
        pass

    def interrupt(line: str) -> None:
        if line.startswith("step 3 "):
            raise Interrupted

    with pytest.raises(Interrupted):
        loop.train(config, train, validation, tmp_path / "resumed.pt", log=interrupt)
    lines: list[str] = []
    resumed, progress = loop.train(
        config, train, validation, tmp_path / "resumed.pt", log=lines.append
    )
    assert lines[0] == "Resumed at step 2"
    assert progress.step == 4
    for name, tensor in whole.state_dict().items():
        assert torch.equal(tensor, resumed.state_dict()[name]), name


def test_refuses_a_checkpoint_from_other_settings(
    tmp_path: Path, takes: tuple[list[Take], list[Take]]
) -> None:
    train, validation = takes
    loop.train(tiny.config(steps=1), train, validation, tmp_path / "checkpoint.pt", log=quiet)
    with pytest.raises(ValueError, match="other settings"):
        loop.train(tiny.config(steps=2), train, validation, tmp_path / "checkpoint.pt", log=quiet)


def test_stops_at_the_deadline_and_still_validates(
    tmp_path: Path, takes: tuple[list[Take], list[Take]]
) -> None:
    train, validation = takes
    _, progress = loop.train(
        tiny.config(), train, validation, tmp_path / "checkpoint.pt", time.time(), log=quiet
    )
    assert progress.step == 0
    assert progress.stopped == "deadline after 0 of 4 steps"
    assert "validationLoss" in progress.history[-1]
    assert (tmp_path / "checkpoint.pt").exists()
