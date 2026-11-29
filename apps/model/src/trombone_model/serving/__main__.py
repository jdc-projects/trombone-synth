"""Worker entrypoint: `python -m trombone_model.serving`."""

import runpod

from trombone_model.serving.handler import handler

runpod.serverless.start({"handler": handler})
