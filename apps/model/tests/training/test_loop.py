import time
from pathlib import Path

import numpy as np
import pytest
import torch

from tests import tiny
from trombone_model.synth.network import Voice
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


QUIET = loop.Runtime(log=quiet)


def test_overfits_a_single_short_note(tmp_path: Path, takes: tuple[list[Take], list[Take]]) -> None:
    note = takes[0][:1]
    config = tiny.config(steps=150, validate_every=150, log_every=1, checkpoint_every=1000)
    _, progress = loop.train(config, loop.Takes(note, note), tmp_path / "checkpoint.pt", QUIET)
    losses = [record["trainLoss"] for record in progress.history if "trainLoss" in record]
    assert np.mean(losses[-3:]) < 0.5 * losses[0]
    assert progress.history[-1]["validationLoss"] < 0.5 * losses[0]


def test_resuming_continues_exactly_where_it_stopped(
    tmp_path: Path, takes: tuple[list[Take], list[Take]]
) -> None:
    train, validation = takes
    config = tiny.config(steps=4)
    whole, _ = loop.train(config, loop.Takes(train, validation), tmp_path / "whole.pt", QUIET)

    class PodStoppedError(Exception):
        pass

    def interrupt(line: str) -> None:
        if line.startswith("step 3 "):
            raise PodStoppedError

    data = loop.Takes(train, validation)
    with pytest.raises(PodStoppedError):
        loop.train(config, data, tmp_path / "resumed.pt", loop.Runtime(log=interrupt))
    lines: list[str] = []
    resumed, progress = loop.train(
        config, data, tmp_path / "resumed.pt", loop.Runtime(log=lines.append)
    )
    assert lines[0] == "Resumed at step 2"
    assert progress.step == 4
    for name, tensor in whole.state_dict().items():
        assert torch.equal(tensor, resumed.state_dict()[name]), name


def test_refuses_a_checkpoint_from_other_settings(
    tmp_path: Path, takes: tuple[list[Take], list[Take]]
) -> None:
    train, validation = takes
    data = loop.Takes(train, validation)
    loop.train(tiny.config(steps=1), data, tmp_path / "checkpoint.pt", QUIET)
    with pytest.raises(ValueError, match="other settings"):
        loop.train(tiny.config(steps=2), data, tmp_path / "checkpoint.pt", QUIET)


def test_stops_at_the_deadline_and_still_validates(
    tmp_path: Path, takes: tuple[list[Take], list[Take]]
) -> None:
    train, validation = takes
    _, progress = loop.train(
        tiny.config(),
        loop.Takes(train, validation),
        tmp_path / "checkpoint.pt",
        loop.Runtime(stop_at=time.time(), log=quiet),
    )
    assert progress.step == 0
    assert progress.stopped == "deadline after 0 of 4 steps"
    assert "validationLoss" in progress.history[-1]
    assert (tmp_path / "checkpoint.pt").exists()


def test_validation_is_the_same_every_time_and_leaves_training_noise_alone(
    takes: tuple[list[Take], list[Take]],
) -> None:
    voice = Voice(tiny.config())
    loss = loop.spectral_loss(tiny.config().loss)
    batches = excerpts.tile(takes[1], excerpts.frames(0.2), 2)
    before = torch.get_rng_state()
    first = loop.validate(voice, loss, batches, torch.device("cpu"))
    assert loop.validate(voice, loss, batches, torch.device("cpu")) == first
    assert torch.equal(torch.get_rng_state(), before)


def test_a_required_gpu_is_never_replaced_by_the_cpu(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(torch.cuda, "is_available", lambda: False)
    with pytest.raises(RuntimeError, match="CUDA was required"):
        loop.choose_device("cuda")
    assert loop.choose_device().type == "cpu"
    assert loop.choose_device("cpu").type == "cpu"
