"""The pod's bootstrap, run with stand-ins for curl and git: it must always terminate the pod."""

import os
import shutil
import signal
import stat
import subprocess
import time
from pathlib import Path

import pytest

from trombone_model.paths import MODEL

BOOTSTRAP = MODEL / "pod/bootstrap.sh"

CURL = """#!/usr/bin/env bash
echo "$@" >> "$CALLS"
count=$(grep -c . "$CALLS")
if (( count <= ${FAILURES:-0} )); then echo 500; else echo 204; fi
"""

GIT = """#!/usr/bin/env bash
echo "git $*" >> "$GIT_CALLS"
if [[ " $* " == *" fetch "* ]]; then
  mkdir -p apps/model/pod
  cp "$FAKE_TRAIN" apps/model/pod/train.sh
fi
"""


@pytest.fixture
def pod(tmp_path: Path) -> dict[str, str]:
    bin_ = tmp_path / "bin"
    bin_.mkdir()
    for name, script in (("curl", CURL), ("git", GIT)):
        (bin_ / name).write_text(script)
        (bin_ / name).chmod(stat.S_IRWXU)
    return {
        "PATH": f"{bin_}:{os.environ['PATH']}",
        "CALLS": str(tmp_path / "calls"),
        "GIT_CALLS": str(tmp_path / "git-calls"),
        "FAKE_TRAIN": str(tmp_path / "train.sh"),
        "TROMBONE_STATE": str(tmp_path / "state"),
        "TROMBONE_WORK": str(tmp_path / "work"),
        "TROMBONE_DEADLINE": str(int(time.time()) + 600),
        "TROMBONE_REPOSITORY": "owner/repo",
        "TROMBONE_COMMIT": "c" * 40,
        "TROMBONE_RETRY_SECONDS": "0",
        "RELEASE_GITHUB_TOKEN": "token",
        "TROMBONE_TERMINATE_KEY": "training-key",
        "RUNPOD_API_KEY": "pod-key",
        "RUNPOD_POD_ID": "pod1",
        "RAN": str(tmp_path / "ran"),
    }


def start(pod: dict[str, str], training: str) -> subprocess.Popen[str]:
    Path(pod["FAKE_TRAIN"]).write_text(f'touch "$RAN"\n{training}\n')
    # The repository's own bootstrap script, under bash as the pod runs it.
    return subprocess.Popen(  # noqa: S603
        [shutil.which("bash") or "/bin/bash", str(BOOTSTRAP)],
        env=pod,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )


def terminations(pod: dict[str, str]) -> list[str]:
    calls = Path(pod["CALLS"])
    return (
        [line for line in calls.read_text().splitlines() if "-X DELETE" in line]
        if calls.exists()
        else []
    )


def finish(process: subprocess.Popen[str]) -> int:
    process.communicate(timeout=60)
    return process.returncode


def test_terminates_after_success(pod: dict[str, str]) -> None:
    assert finish(start(pod, "exit 0")) == 0
    assert Path(pod["RAN"]).exists()
    (call,) = terminations(pod)
    assert call.endswith("https://api.runpod.io/v2/pods/pod1")
    assert "Bearer pod-key" in call
    git = Path(pod["GIT_CALLS"]).read_text().splitlines()
    assert any("fetch --quiet --depth=1" in line and line.endswith("c" * 40) for line in git)
    assert git[-1] == "git checkout --quiet --detach FETCH_HEAD"


def test_terminates_after_failure(pod: dict[str, str]) -> None:
    assert finish(start(pod, "exit 3")) == 3
    assert len(terminations(pod)) == 1


def test_terminates_at_the_deadline(pod: dict[str, str]) -> None:
    pod["TROMBONE_DEADLINE"] = str(int(time.time()) + 2)
    began = time.monotonic()
    assert finish(start(pod, "sleep 60")) == 124
    assert time.monotonic() - began < 20
    assert len(terminations(pod)) == 1


def test_terminates_on_a_signal(pod: dict[str, str]) -> None:
    process = start(pod, "sleep 60")
    while not Path(pod["RAN"]).exists():
        time.sleep(0.05)
    process.send_signal(signal.SIGTERM)
    assert finish(process) == 143
    assert len(terminations(pod)) == 1


def test_a_restarted_container_terminates_without_training(pod: dict[str, str]) -> None:
    Path(pod["TROMBONE_STATE"]).mkdir()
    (Path(pod["TROMBONE_STATE"]) / "attempted").touch()
    assert finish(start(pod, "exit 0")) == 1
    assert not Path(pod["RAN"]).exists()
    assert len(terminations(pod)) == 1


def test_a_start_after_the_deadline_terminates_without_training(pod: dict[str, str]) -> None:
    pod["TROMBONE_DEADLINE"] = str(int(time.time()) - 1)
    assert finish(start(pod, "exit 0")) == 1
    assert not Path(pod["RAN"]).exists()
    assert len(terminations(pod)) == 1


def test_falls_back_to_the_training_key_and_retries(pod: dict[str, str]) -> None:
    pod["FAILURES"] = "3"
    assert finish(start(pod, "exit 0")) == 0
    calls = terminations(pod)
    assert len(calls) == 4
    assert ["pod-key" in call for call in calls] == [True, False, True, False]
