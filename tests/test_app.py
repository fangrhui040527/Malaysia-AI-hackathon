import base64
import json

import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient

from spine_service.app import create_app, decode_jpeg
from spine_service.contract import SpinalStatus
from spine_service.pipeline import Pipeline
from spine_service.status import DEFAULT_THRESHOLDS, load_thresholds
from tests.helpers import make_raw, straight_spine, upright_body


def jpeg_b64():
    ok, buf = cv2.imencode(".jpg", np.zeros((64, 64, 3), dtype=np.uint8))
    return base64.b64encode(buf.tobytes()).decode()


def client():
    pipe = Pipeline(lambda img: make_raw(upright_body(), straight_spine()), load_thresholds(DEFAULT_THRESHOLDS))
    return TestClient(create_app(pipe))


def test_health():
    r = client().get("/health")
    assert r.status_code == 200 and r.json()["ok"] is True


def test_ws_returns_spinal_status():
    with client().websocket_connect("/ws/infer") as ws:
        ws.send_text(json.dumps({"session_id": "s", "step": "side_stance", "timestamp_ms": 5, "image_b64": jpeg_b64()}))
        s = SpinalStatus.model_validate(ws.receive_json())
        assert s.timestamp_ms == 5 and s.quality.ok


def test_ws_forward_bend_carries_the_browser_rib_hump_estimate():
    with client().websocket_connect("/ws/infer") as ws:
        ws.send_json({"session_id": "s", "step": "forward_bend", "timestamp_ms": 5, "image_b64": jpeg_b64(),
                      "trunk_rotation_deg": -6.5})
        assert ws.receive_json()["trunk_rotation_deg"] == -6.5
        ws.send_json({"session_id": "s", "step": "forward_bend", "timestamp_ms": 6, "image_b64": jpeg_b64(),
                      "trunk_rotation_deg": 90})
        assert "error" in ws.receive_json()


@pytest.mark.parametrize("step", ["side_bend_left", "side_bend_right"])
def test_ws_side_bend_steps_return_the_lean(step):
    with client().websocket_connect("/ws/infer") as ws:
        ws.send_json({"session_id": "s", "step": step, "timestamp_ms": 5, "image_b64": jpeg_b64()})
        reply = ws.receive_json()
        assert reply["step"] == step and reply["side_bend_deg"] is not None


def test_ws_bad_message_returns_error_and_stays_open():
    with client().websocket_connect("/ws/infer") as ws:
        ws.send_text(json.dumps({"session_id": "s", "step": "nope", "timestamp_ms": 5, "image_b64": ""}))
        assert "error" in ws.receive_json()
        ws.send_text(json.dumps({"session_id": "s", "step": "side_stance", "timestamp_ms": 6, "image_b64": "!!!"}))
        assert "error" in ws.receive_json()
        ws.send_text(json.dumps({"session_id": "s", "step": "side_stance", "timestamp_ms": 7, "image_b64": jpeg_b64()}))
        assert ws.receive_json()["timestamp_ms"] == 7


@pytest.mark.parametrize("payload", ["", "eA==", "null", "[]", "{}", '{"image_b64":""}'])
def test_bad_frames_do_not_break_connection(payload):
    with client().websocket_connect("/ws/infer") as ws:
        ws.send_text(payload)
        assert "error" in ws.receive_json()
        ws.send_json({"session_id": "s", "step": "front_stance", "timestamp_ms": 9, "image_b64": jpeg_b64()})
        assert ws.receive_json()["timestamp_ms"] == 9


def test_binary_message_rejected_with_connection_recovery():
    with client().websocket_connect("/ws/infer") as ws:
        ws.send_bytes(b"not-json")
        assert "error" in ws.receive_json()
        ws.send_json({"session_id": "s", "step": "walking", "timestamp_ms": 10, "image_b64": jpeg_b64()})
        assert ws.receive_json()["step"] == "walking"


def test_summary_cannot_be_requested_as_live_step():
    with client().websocket_connect("/ws/infer") as ws:
        ws.send_json({"session_id": "s", "step": "summary", "timestamp_ms": 0, "image_b64": jpeg_b64()})
        assert "error" in ws.receive_json()


def test_untrusted_browser_origin_rejected():
    from starlette.websockets import WebSocketDisconnect
    with pytest.raises(WebSocketDisconnect):
        with client().websocket_connect("/ws/infer", headers={"origin": "https://untrusted.example"}):
            pass


@pytest.mark.parametrize("data", ["", "!!!", base64.b64encode(b"x").decode()])
def test_bad_jpeg_is_value_error(data):
    with pytest.raises(ValueError): decode_jpeg(data)


def test_png_rejected_and_large_jpeg_rejected():
    for ext, shape in [(".png", (32, 32, 3)), (".jpg", (2100, 2100, 3))]:
        _, data = cv2.imencode(ext, np.zeros(shape, np.uint8))
        with pytest.raises(ValueError):
            decode_jpeg(base64.b64encode(data).decode())


def test_runtime_failure_replies_error_then_recovers():
    count = 0
    def estimator(image):
        nonlocal count
        count += 1
        if count == 1: raise RuntimeError("backend failed")
        return make_raw(upright_body(), straight_spine())
    c = TestClient(create_app(Pipeline(estimator, load_thresholds(DEFAULT_THRESHOLDS))))
    with c.websocket_connect("/ws/infer") as ws:
        for expected in ["error", "regions"]:
            ws.send_json({"session_id": "s", "step": "walking", "timestamp_ms": 0, "image_b64": jpeg_b64()})
            assert expected in ws.receive_json()


def test_tunnel_origin_only_trusted_when_opted_in():
    from starlette.websockets import WebSocketDisconnect
    pipe = Pipeline(lambda img: make_raw(upright_body(), straight_spine()), load_thresholds(DEFAULT_THRESHOLDS))
    tunnel = {"origin": "https://qty-rec-demo.trycloudflare.com"}
    with pytest.raises(WebSocketDisconnect):
        with TestClient(create_app(pipe)).websocket_connect("/ws/infer", headers=tunnel):
            pass
    with TestClient(create_app(pipe, allow_tunnel=True)).websocket_connect("/ws/infer", headers=tunnel):
        pass
    with pytest.raises(WebSocketDisconnect):
        with TestClient(create_app(pipe, allow_tunnel=True)).websocket_connect(
                "/ws/infer", headers={"origin": "https://evil.trycloudflare.com.example"}):
            pass
