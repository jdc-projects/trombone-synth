import json
from pathlib import Path
from typing import Any

import httpx
import pytest

from trombone_model.training import pod

ENVIRONMENT = {
    "RUNPOD_POD_ID": "pod1",
    "RUNPOD_API_KEY": "pod-key",
    "TROMBONE_TERMINATE_KEY": "training-key",
    "TROMBONE_LAUNCHED_AT": "1764470000.5",
    "TROMBONE_TRIGGER": "actions",
    "TROMBONE_REPOSITORY": "owner/repo",
    "RELEASE_GITHUB_TOKEN": "token",
}


def runs(tmp_path: Path, **record: Any) -> Path:
    folder = tmp_path / "runs/model-professional-abc/release"
    folder.mkdir(parents=True)
    run = {
        "tag": "model-professional-abc",
        "model": "professional",
        "smoke": False,
        "complete": True,
        "hardware": "NVIDIA RTX A4000",
        "durationSeconds": 600,
        "costUsd": 0.04,
        "result": "finished",
        "metrics": {"validationLoss": 3.2},
        "commit": "c" * 40,
    } | record
    (folder / "run.json").write_text(json.dumps(run))
    (folder / "manifest.json").write_text("{}")
    (folder / "model.safetensors").write_bytes(b"weights")
    return tmp_path / "runs"


def test_reads_the_price_with_whichever_key_works() -> None:
    def answer(request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/v2/pods/pod1"
        if request.headers["Authorization"] == "Bearer pod-key":
            return httpx.Response(403)
        return httpx.Response(200, json={"cost": 0.25})

    assert pod.price(ENVIRONMENT, httpx.MockTransport(answer)) == 0.25


def test_fails_when_no_key_can_read_the_pod() -> None:
    with pytest.raises(RuntimeError, match="No key"):
        pod.price(ENVIRONMENT, httpx.MockTransport(lambda _: httpx.Response(403)))


def test_a_complete_full_run_takes_the_canonical_tag(tmp_path: Path) -> None:
    release = pod.plan(runs(tmp_path), ENVIRONMENT)
    assert release.tag == "model-professional-abc"
    assert not release.prerelease
    assert release.record["trigger"] == "actions"
    assert release.record["podId"] == "pod1"


def test_a_run_stopped_at_its_deadline_is_a_partial_prerelease(tmp_path: Path) -> None:
    release = pod.plan(runs(tmp_path, complete=False), ENVIRONMENT)
    assert release.tag == "model-professional-abc-partial-1764470000"
    assert release.prerelease


def test_smoke_and_dev_runs_are_prereleases(tmp_path: Path) -> None:
    smoke = pod.plan(
        runs(tmp_path / "a", tag="model-professional-abc-smoke", smoke=True), ENVIRONMENT
    )
    assert smoke.tag == "model-professional-abc-smoke"
    assert smoke.prerelease
    dev = pod.plan(runs(tmp_path / "b"), ENVIRONMENT | {"TROMBONE_SUFFIX": "-dev-1234567"})
    assert dev.tag == "model-professional-abc-dev-1234567"
    assert dev.prerelease
    partial = pod.plan(
        runs(tmp_path / "c", complete=False), ENVIRONMENT | {"TROMBONE_SUFFIX": "-dev-1234567"}
    )
    assert partial.tag == "model-professional-abc-dev-1234567-partial-1764470000"


def test_needs_exactly_one_run(tmp_path: Path) -> None:
    with pytest.raises(RuntimeError, match="found 0"):
        pod.plan(tmp_path, ENVIRONMENT)


class GitHub:
    """A fake of the release endpoints used, recording every request."""

    def __init__(self, existing: bool = False, upload: int = 201, tag_delete: int = 204) -> None:
        self.requests: list[httpx.Request] = []
        self.existing = existing
        self.upload = upload
        self.tag_delete = tag_delete

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        path, method = request.url.path, request.method
        release = {"id": 7, "url": "https://api.github.com/repos/owner/repo/releases/7"}
        if method == "GET" and "/releases/tags/" in path:
            return httpx.Response(200 if self.existing else 404, json=release | {"html_url": "old"})
        if method == "POST" and path.endswith("/releases"):
            return httpx.Response(201, json=release)
        if method == "PATCH":
            return httpx.Response(200, json=release | {"html_url": "new"})
        if method == "DELETE":
            return httpx.Response(self.tag_delete if "/git/refs/" in path else 204)
        return httpx.Response(self.upload)

    def calls(self) -> list[str]:
        return [f"{request.method} {request.url.path}" for request in self.requests]


def test_publishes_a_draft_and_releases_it_once_every_asset_is_attached(tmp_path: Path) -> None:
    github = GitHub()
    release = pod.plan(runs(tmp_path), ENVIRONMENT)
    assert pod.publish(release, "owner/repo", "token", httpx.MockTransport(github)) == "new"
    assert github.calls() == [
        "GET /repos/owner/repo/releases/tags/model-professional-abc",
        "POST /repos/owner/repo/releases",
        "POST /repos/owner/repo/releases/7/assets",
        "POST /repos/owner/repo/releases/7/assets",
        "POST /repos/owner/repo/releases/7/assets",
        "PATCH /repos/owner/repo/releases/7",
    ]
    created = json.loads(github.requests[1].content)
    assert created["draft"] is True
    assert created["target_commitish"] == "c" * 40
    assert "triggered from actions" in created["body"]
    uploaded = json.loads(github.requests[4].content)
    assert uploaded["trigger"] == "actions"
    assert github.requests[1].headers["Authorization"] == "Bearer token"


def test_leaves_a_published_full_release_alone(tmp_path: Path) -> None:
    github = GitHub(existing=True)
    release = pod.plan(runs(tmp_path), ENVIRONMENT)
    assert pod.publish(release, "owner/repo", "token", httpx.MockTransport(github)) == "old"
    assert len(github.requests) == 1


def test_replaces_a_repeated_smoke_release(tmp_path: Path) -> None:
    github = GitHub(existing=True)
    release = pod.plan(runs(tmp_path, tag="model-professional-abc-smoke", smoke=True), ENVIRONMENT)
    pod.publish(release, "owner/repo", "token", httpx.MockTransport(github))
    assert github.calls()[1:3] == [
        "DELETE /repos/owner/repo/releases/7",
        "DELETE /repos/owner/repo/git/refs/tags/model-professional-abc-smoke",
    ]


def test_stops_on_a_github_error(tmp_path: Path) -> None:
    release = pod.plan(runs(tmp_path), ENVIRONMENT)
    with pytest.raises(httpx.HTTPStatusError):
        pod.publish(
            release, "owner/repo", "token", httpx.MockTransport(lambda _: httpx.Response(500))
        )


def test_the_command_line(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    def price(_: dict[str, str]) -> float:
        return 0.3

    monkeypatch.setattr(pod, "price", price)
    pod.main(["price"], ENVIRONMENT)
    published: list[str] = []

    def publish(release: pod.Release, *_: object) -> str:
        published.append(release.tag)
        return "url"

    monkeypatch.setattr(pod, "publish", publish)
    pod.main(["publish", str(runs(tmp_path))], ENVIRONMENT)
    assert published == ["model-professional-abc"]
    assert capsys.readouterr().out.split() == ["0.3", "url"]
    with pytest.raises(SystemExit):
        pod.main([], ENVIRONMENT)


def test_removes_its_draft_when_an_upload_fails(tmp_path: Path) -> None:
    github = GitHub(upload=500)
    release = pod.plan(runs(tmp_path), ENVIRONMENT)
    with pytest.raises(httpx.HTTPStatusError):
        pod.publish(release, "owner/repo", "token", httpx.MockTransport(github))
    assert github.calls()[-1] == "DELETE /repos/owner/repo/releases/7"


def test_stops_when_an_old_tag_cannot_be_removed(tmp_path: Path) -> None:
    github = GitHub(existing=True, tag_delete=403)
    release = pod.plan(runs(tmp_path, tag="model-professional-abc-smoke", smoke=True), ENVIRONMENT)
    with pytest.raises(httpx.HTTPStatusError):
        pod.publish(release, "owner/repo", "token", httpx.MockTransport(github))
    assert not any(call.startswith("POST") for call in github.calls())
