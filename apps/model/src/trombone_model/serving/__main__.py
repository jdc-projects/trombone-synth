"""Worker entrypoint: `python -m trombone_model.serving`."""

import os

import runpod

from trombone_model.serving import reporting
from trombone_model.serving.handler import load_models, make_handler

reporting.start(
    os.environ.get("SENTRY_DSN"),
    os.environ.get("APP_VERSION"),
    os.environ.get("SENTRY_ENVIRONMENT"),
)
runpod.serverless.start({"handler": reporting.reported(make_handler(load_models()))})
