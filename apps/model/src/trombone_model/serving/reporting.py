"""Worker errors to Sentry, without request content: docs/specs/operations/observability.md."""

from typing import Any, cast

import sentry_sdk
from sentry_sdk.traces import SpanStatus

from trombone_model.serving.handler import Handler, Job


def start(dsn: str | None, release: str | None, environment: str | None = None) -> None:
    """Reports errors only when a DSN is configured, as it is in deployment.

    Tagged `worker`, to tell its events apart in the shared project (observability.md).
    """
    if dsn:
        sentry_sdk.init(
            dsn=dsn,
            release=release,
            environment=environment,
            # Every render, as the API traces every request; a job's trace says whether it is kept.
            traces_sample_rate=1.0,
            # Stack frames would otherwise carry the request: the user's melody.
            data_collection={"user_info": False, "stack_frame_variables": False},
        )
        sentry_sdk.get_global_scope().set_tag("component", "worker")


def sentry_trace(job: Job) -> str | None:
    """The trace the job belongs to, as the API hands it over (the contract's `trace`)."""
    value: object = job
    for key in ("input", "trace", "sentryTrace"):
        value = cast("dict[str, object]", value).get(key) if isinstance(value, dict) else None
    return value if isinstance(value, str) else None


def reported(handler: Handler) -> Handler:
    """`handler` as a span of the job's trace, with any exception sent to Sentry before the SDK
    turns it into a job error."""

    def handle(job: Job) -> dict[str, Any]:
        # A scope of the job's own, so its trace ends with it and nothing after is filed under it.
        with sentry_sdk.isolation_scope():
            incoming = sentry_trace(job)
            if incoming:
                sentry_sdk.continue_trace({"sentry-trace": incoming})
            else:
                sentry_sdk.new_trace()
            # Named for what it does, without the input: the user's melody.
            with sentry_sdk.start_span(name="render") as span:
                try:
                    result = handler(job)
                except Exception:
                    sentry_sdk.capture_exception()
                    raise
                # A request the worker turns down is answered, not raised, but the render failed.
                if "error" in result:
                    span.status = SpanStatus.ERROR
                return result

    return handle
