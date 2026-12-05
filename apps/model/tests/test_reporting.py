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
            "traces_sample_rate": 0,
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
