from typing import Any

import pytest
import sentry_sdk

from trombone_model.serving import reporting


def test_reports_nothing_without_a_dsn(monkeypatch: pytest.MonkeyPatch) -> None:
    started: list[Any] = []

    def init(**options: Any) -> None:
        started.append(options)

    tags: dict[str, str] = {}

    class Scope:
        def set_tag(self, key: str, value: str) -> None:
            tags[key] = value

    monkeypatch.setattr(sentry_sdk, "init", init)
    monkeypatch.setattr(sentry_sdk, "get_global_scope", Scope)
    reporting.start(None, "abc")
    assert started == []
    reporting.start("https://key@sentry.invalid/1", "abc", "production")
    assert started == [
        {
            "dsn": "https://key@sentry.invalid/1",
            "release": "abc",
            "environment": "production",
            "traces_sample_rate": 1.0,
            "data_collection": {"user_info": False, "stack_frame_variables": False},
        }
    ]
    assert tags == {"component": "worker"}


def test_reports_a_failure_and_passes_it_on(monkeypatch: pytest.MonkeyPatch) -> None:
    captured: list[bool] = []
    monkeypatch.setattr(sentry_sdk, "capture_exception", lambda: captured.append(True))

    def broken(job: dict[str, Any]) -> dict[str, Any]:
        raise RuntimeError("out of memory")

    with pytest.raises(RuntimeError, match="out of memory"):
        reporting.reported(broken)({"input": {}})
    assert captured == [True]
    assert reporting.reported(lambda job: {"ok": True})({"input": {}}) == {"ok": True}


def test_joins_the_trace_it_is_handed(monkeypatch: pytest.MonkeyPatch) -> None:
    continued: list[dict[str, str]] = []
    new: list[bool] = []
    monkeypatch.setattr(sentry_sdk, "continue_trace", continued.append)
    monkeypatch.setattr(sentry_sdk, "new_trace", lambda: new.append(True))
    incoming = f"{'a' * 32}-{'b' * 16}-1"

    handle = reporting.reported(lambda job: {"ok": True})
    assert handle({"input": {"trace": {"sentryTrace": incoming}}}) == {"ok": True}
    assert continued == [{"sentry-trace": incoming}]
    assert new == []

    jobs: list[dict[str, Any]] = [
        {"input": {}},
        {"input": "nonsense"},
        {"input": {"trace": "x"}},
        {},
    ]
    for job in jobs:
        handle(job)
    assert len(new) == 4
    assert len(continued) == 1


@pytest.mark.parametrize(
    ("job", "expected"),
    [
        ({"input": {"trace": {"sentryTrace": "t"}}}, "t"),
        ({"input": {"trace": {"sentryTrace": 1}}}, None),
        ({"input": {"trace": {}}}, None),
        ({"input": {}}, None),
        ({}, None),
    ],
)
def test_reads_the_trace_from_the_input(job: dict[str, Any], expected: str | None) -> None:
    assert reporting.sentry_trace(job) == expected


def test_marks_a_turned_down_render_failed(monkeypatch: pytest.MonkeyPatch) -> None:
    statuses: list[str] = []

    class Span:
        status = "ok"

        def __enter__(self) -> "Span":
            return self

        def __exit__(self, *_: object) -> None:
            statuses.append(self.status)

    def start_span(**_: object) -> Span:
        return Span()

    monkeypatch.setattr(sentry_sdk, "start_span", start_span)
    reporting.reported(lambda job: {"error": "Invalid request"})({"input": {}})
    reporting.reported(lambda job: {"audio": "..."})({"input": {}})
    assert statuses == ["error", "ok"]


def test_keeps_each_jobs_trace_to_itself() -> None:
    sentry_sdk.init(dsn=None, traces_sample_rate=1.0)
    incoming = "a" * 32
    within: list[str | None] = []

    def handler(job: dict[str, Any]) -> dict[str, Any]:
        within.append(sentry_sdk.get_traceparent())
        return {"ok": True}

    reporting.reported(handler)({"input": {"trace": {"sentryTrace": f"{incoming}-{'b' * 16}-1"}}})

    assert (within[0] or "").startswith(incoming)
    # Whatever is reported after the job is not filed under its trace.
    assert not (sentry_sdk.get_traceparent() or "").startswith(incoming)
