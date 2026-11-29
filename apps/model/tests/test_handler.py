from typing import Any

import pytest

from trombone_model.serving.handler import handler

VALID: dict[str, Any] = {"version": 1, "voice": "open", "f0Hz": [220.0], "loudnessDb": [-30.0]}


INVALID: list[Any] = [
    None,
    {},
    VALID | {"voice": "flute"},
    VALID | {"version": 2},
    VALID | {"f0Hz": []},
    VALID | {"extra": True},
    VALID | {"loudnessDb": [-30.0, -31.0]},
]


@pytest.mark.parametrize("request_input", INVALID)
def test_rejects_requests_that_break_the_contract(request_input: Any) -> None:
    assert handler({"input": request_input})["error"].startswith("Invalid request")


def test_reports_that_no_model_is_loaded() -> None:
    assert handler({"input": VALID}) == {"error": "No model is loaded"}
