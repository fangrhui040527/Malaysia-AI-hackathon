import json
from types import SimpleNamespace
from unittest.mock import Mock

import pytest
from fastapi.testclient import TestClient

from spine_service.app import create_app
from spine_service.coach import Coach
from spine_service.pipeline import Pipeline
from spine_service.status import DEFAULT_THRESHOLDS, load_thresholds
from tests.test_wording import assert_plain

URL = "/coach/scan-explanation"
ORIGIN = {"origin": "http://127.0.0.1:5173"}
FINDING = {"region": "upper_back", "angles": {"kyphosis_deg": 18, "lateral_deg": 6},
           "status": "watch", "quality_ok": True, "incomplete_scan": True}


@pytest.fixture
def service():
    provider = Mock()
    app = create_app(Pipeline(lambda _: None, load_thresholds(DEFAULT_THRESHOLDS)), coach=Coach(provider))
    with TestClient(app) as client:
        yield client, provider.messages.create


def test_explains_only_triggering_measurement(service):
    client, call = service
    message = "The sideways curve of your upper back fell outside the scan's typical range."
    call.return_value = SimpleNamespace(stop_reason="end_turn", content=[
        SimpleNamespace(type="text", text=json.dumps({"explanation": message}))])
    response = client.post(URL, headers=ORIGIN, json=FINDING)
    assert response.json() == {"source": "claude", "explanation": message}
    args = call.call_args.kwargs
    assert args["model"] == "claude-haiku-5-5" and args["output_config"]["effort"] == "medium"
    payload = json.loads(args["messages"][0]["content"])
    assert payload["incomplete_scan"] is True
    assert [item["degrees"] for item in payload["measurements"]] == [6]


@pytest.mark.parametrize("change", [{"quality_ok": False}, {"status": "unknown", "angles": {}}])
def test_unclear_finding_has_no_model_call(service, change):
    client, call = service
    out = client.post(URL, headers=ORIGIN, json=FINDING | change).json()
    assert out["source"] == "template" and "clearly" in out["explanation"]
    call.assert_not_called()


@pytest.mark.parametrize("bad", [True, False])
def test_invalid_or_unavailable_provider_returns_evidence(service, bad):
    client, call = service
    if bad:
        call.return_value = SimpleNamespace(stop_reason="end_turn", content=[SimpleNamespace(type="text", text="{}")])
    else:
        call.side_effect = TimeoutError()
    out = client.post(URL, headers=ORIGIN, json=FINDING).json()
    assert out["source"] == "template" and "sideways upper-back curve" in out["explanation"]
    assert out["explanation"].startswith("This area was noted") and "worth monitoring" in out["explanation"]
    assert_plain(out["explanation"])


def test_ai_is_told_to_avoid_flag_wording(service):
    client, call = service
    call.side_effect = TimeoutError()
    client.post(URL, headers=ORIGIN, json=FINDING)
    assert "Never write 'flag'" in call.call_args.kwargs["system"]


def test_rejects_foreign_origin_and_unexpected_data(service):
    client, call = service
    assert client.post(URL, headers={"origin": "https://elsewhere.example"}, json=FINDING).status_code == 403
    for change in [{"image": "jpeg"}, {"angles": {"tilt_deg": 12}}]:
        assert client.post(URL, headers=ORIGIN, json=FINDING | change).status_code == 422
    call.assert_not_called()
