"""Worker errors to Sentry, without request content: docs/specs/operations/observability.md."""

from typing import Any

import sentry_sdk

from trombone_model.serving.handler import Handler, Job


def start(dsn: str | None, release: str | None) -> None:
    """Reports errors only when a DSN is configured, as it is in deployment."""
    if dsn:
        sentry_sdk.init(
            dsn=dsn,
            release=release,
            traces_sample_rate=0,
            # Stack frames would otherwise carry the request: the user's melody.
            data_collection={"user_info": False, "stack_frame_variables": False},
        )


def reported(handler: Handler) -> Handler:
    """`handler`, with any exception sent to Sentry before the SDK turns it into a job error."""

    def handle(job: Job) -> dict[str, Any]:
        try:
            return handler(job)
        except Exception:
            # The exception, not the job: its input is the user's melody.
            sentry_sdk.capture_exception()
            raise

    return handle
