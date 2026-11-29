"""Validate inference requests against the contract shared with the API."""

import json
from pathlib import Path
from typing import Any

from jsonschema import Draft202012Validator

SCHEMA_PATH = (
    Path(__file__).parents[5] / "packages/contracts/generated/inference-request.schema.json"
)


def load_validator(path: Path = SCHEMA_PATH) -> Draft202012Validator:
    return Draft202012Validator(json.loads(path.read_text()))


def handler(job: dict[str, Any]) -> dict[str, str]:
    request: Any = job.get("input")
    errors = [error.message for error in load_validator().iter_errors(request)]
    if errors:
        return {"error": f"Invalid request: {errors[0]}"}
    if len(request["f0Hz"]) != len(request["loudnessDb"]):
        return {"error": "Invalid request: f0Hz and loudnessDb must be the same length"}
    return {"error": "No model is loaded"}
