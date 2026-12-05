"""Routes for a scan's own Hi3D 3D spine."""
import base64

import pytest
from fastapi.testclient import TestClient

from spine_service.app import create_app
from spine_service.history import History
from spine_service.personal import PersonalSpine
from spine_service.pipeline import Pipeline
from tests.fakes import spine_summary
from tests.test_personal import GLB, PNG, FakeHi3D

UI = {"origin": "http://127.0.0.1:8001"}
TH = {"neck.forward_deg": {"normal": [0, 15], "watch": [15, 25]}}
PICS = {"images": [base64.b64encode(PNG).decode()] * 4}


class Login:
    def status(self):
        return {"connected": True}


@pytest.fixture
def env(tmp_path):
    history = History.open(tmp_path, None)
    pid = history.create_profile({"name": "Aisha"})["id"]
    sid = history.save_spine(pid, spine_summary(5.0))["session_id"]
    hi3d = FakeHi3D()
    personal = PersonalSpine(history.store, hi3d, history.personal_dir, fetch=lambda url: GLB)
    personal.watch = lambda session_id: None  # tests step the job by hand
    c = TestClient(create_app(Pipeline(lambda _: None, TH), hi3d=Login(), history=history, personal=personal))
    yield c, hi3d, personal, sid
    history.close()


def test_quote_approve_progress_and_download(env):
    c, hi3d, personal, sid = env
    assert c.get(f"/sessions/{sid}/personal-spine").json() == {"status": "none", "hi3d_connected": True}
    q = c.post(f"/sessions/{sid}/personal-spine/quote", json=PICS, headers=UI).json()
    assert q["points"] == 30 and q["quote_id"] == "quote_1"
    assert c.post(f"/sessions/{sid}/personal-spine/approve", json={"quote_id": "quote_1"}, headers=UI).json() == \
        {"status": "running"}
    assert c.get(f"/sessions/{sid}/personal-spine.glb").status_code == 404
    hi3d.task_status = "succeeded"
    personal.step(sid)
    assert c.get(f"/sessions/{sid}/personal-spine").json()["status"] == "ready"
    r = c.get(f"/sessions/{sid}/personal-spine.glb")
    assert r.status_code == 200 and r.content == GLB and r.headers["content-type"] == "model/gltf-binary"


def test_spending_routes_need_the_local_ui(env):
    c, hi3d, _, sid = env
    assert c.post(f"/sessions/{sid}/personal-spine/quote", json=PICS).status_code == 403
    assert c.post(f"/sessions/{sid}/personal-spine/approve", json={"quote_id": "q"},
                  headers={"origin": "https://evil.example"}).status_code == 403
    assert hi3d.calls == []


@pytest.mark.parametrize("body,code", [
    ({"images": ["!!!not base64!!!"] * 4}, 422),
    ({"images": [base64.b64encode(PNG).decode()] * 3}, 422),
    ({"images": [base64.b64encode(b"GIF89a....").decode()] * 4}, 409),
])
def test_bad_pictures(env, body, code):
    c, *_, sid = env
    assert c.post(f"/sessions/{sid}/personal-spine/quote", json=body, headers=UI).status_code == code


def test_wrong_quote_and_double_approval_are_refused(env):
    c, hi3d, _, sid = env
    c.post(f"/sessions/{sid}/personal-spine/quote", json=PICS, headers=UI)
    assert c.post(f"/sessions/{sid}/personal-spine/approve", json={"quote_id": "old"}, headers=UI).status_code == 409
    c.post(f"/sessions/{sid}/personal-spine/approve", json={"quote_id": "quote_1"}, headers=UI)
    assert c.post(f"/sessions/{sid}/personal-spine/approve", json={"quote_id": "quote_1"}, headers=UI).status_code == 409
    assert [n for n, _ in hi3d.calls].count("create_generation") == 1


def test_hi3d_logged_out_and_unknown_scan(env):
    c, hi3d, _, sid = env
    hi3d.connected = False
    r = c.post(f"/sessions/{sid}/personal-spine/quote", json=PICS, headers=UI)
    assert r.status_code == 409 and "not connected" in r.json()["detail"]
    assert c.get("/sessions/999/personal-spine").status_code == 404


def test_off_without_the_service_part(tmp_path):
    history = History.open(tmp_path, None)
    pid = history.create_profile({"name": "A"})["id"]
    sid = history.save_spine(pid, spine_summary())["session_id"]
    c = TestClient(create_app(Pipeline(lambda _: None, TH), hi3d=Login(), history=history))
    assert c.get(f"/sessions/{sid}/personal-spine").status_code == 503
    history.close()
