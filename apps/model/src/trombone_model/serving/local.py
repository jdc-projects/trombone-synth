"""
`python -m trombone_model.serving.local`: the worker on the Runpod SDK's local server, for
development and tests, serving the models in `apps/model/models/`. `npm run models` fetches the
deployed ones; `npm run models -- --fixture` writes an untrained stand-in.
"""

import os
import sys
from pathlib import Path

import runpod

from trombone_model.paths import MODEL
from trombone_model.serving.handler import load_models, make_handler

MODELS = Path(os.environ.get("TROMBONE_MODELS", MODEL / "models"))
PORT = os.environ.get("WORKER_PORT", "3002")

if __name__ == "__main__":  # pragma: no cover - starts a server
    models = load_models(MODELS)
    if not models:
        print(f"No models in {MODELS}: run `npm run models`, or with --fixture", file=sys.stderr)
    handler = make_handler(models)
    sys.argv = [sys.argv[0], "--rp_serve_api", "--rp_api_host", "127.0.0.1", "--rp_api_port", PORT]
    runpod.serverless.start({"handler": handler})
