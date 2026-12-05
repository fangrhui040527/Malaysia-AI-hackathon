"""History routes: profiles, saving sessions, similar scans, search, coach memory, origin checks."""
import json

import pytest
from fastapi.testclient import TestClient

from spine_service.app import create_app
from spine_service.coach import Coach
from spine_service.history import History
from spine_service.pipeline import Pipeline
from tests.fakes import WordEmbedder, spine_summary
from tests.test_coach import KNEE, advice_json, fake_client

UI = {"origin": "http://127.0.0.1:8001"}
TH = {"neck.forward_deg": {"normal": [0, 15], "watch": [15, 25]}}
BODY = {"mode": "badminton", "flags": [KNEE], "answers": {"age": 30, "pain": ["knee_R"]}, "stats": {"reps": 10},
        "coach": {"headline": "Your right knee caves in.", "bones": [], "exercises": [{"id": "clamshell", "why": "hips"}],
                  "outlook": {"keep": [], "fix": [], "caveat": ""}, "red_flag": False, "refer_text": "",
                  "source": "offline"}}


@pytest.fixture
def env(tmp_path):
    history = History.open(tmp_path, WordEmbedder())
    client, msgs = fake_client(text=advice_json())
    c = TestClient(create_app(Pipeline(lambda _: None, TH), coach=Coach(client), history=history))
    yield c, msgs
    history.close()


def make_profile(c, name="Aisha"):
    r = c.post("/profiles", json={"name": name, "birth_year": 2001, "sex": "female", "height_cm": 160}, headers=UI)
    assert r.status_code == 201
    return r.json()["id"]


def save_scan(c, pid, lateral=3.0, **kw):
    r = c.post("/sessions/spine", json={"profile_id": pid, "summary": spine_summary(lateral, **kw).model_dump(mode="json")},
               headers=UI)
    assert r.status_code == 201, r.text
    return r.json()["session_id"]


def test_profiles_crud_and_duplicate_names(env):
    c, _ = env
    pid = make_profile(c)
    assert c.post("/profiles", json={"name": " aisha "}, headers=UI).status_code == 409
    assert [p["name"] for p in c.get("/profiles").json()] == ["Aisha"]
    assert c.get(f"/profiles/{pid}").json()["height_cm"] == 160
    assert c.get("/profiles/999").status_code == 404


def test_writes_need_the_local_ui_origin_and_valid_fields(env):
    c, _ = env
    assert c.post("/profiles", json={"name": "X"}).status_code == 403
    assert c.post("/profiles", json={"name": "X"}, headers={"origin": "https://evil.example"}).status_code == 403
    assert c.post("/profiles", json={"name": ""}, headers=UI).status_code == 422
    assert c.post("/profiles", json={"name": "X", "password": "no"}, headers=UI).status_code == 422
    pid = make_profile(c)
    assert c.delete(f"/profiles/{pid}").status_code == 403


def test_spine_scan_round_trip_similar_and_search(env):
    c, _ = env
    pid = make_profile(c)
    first = save_scan(c, pid, 5.0, scoliosis="likely", angle=24.0)
    second = save_scan(c, pid, 4.8)
    session = c.get(f"/sessions/{first}").json()
    assert session["conditions"]["scoliosis"]["level"] == "likely" and "T1" in session["bones"]
    assert session["reports"][0]["text"].startswith("Spine scan on")
    assert [s["id"] for s in c.get(f"/profiles/{pid}/sessions").json()] == [second, first]
    assert c.get(f"/sessions/{second}/similar").json()[0]["session_id"] == first
    hit = c.get("/search", params={"q": "scoliosis curve bulging right", "profile_id": pid}).json()[0]
    assert hit["session_id"] == first


def test_single_frames_cannot_be_saved_as_a_scan(env):
    c, _ = env
    pid = make_profile(c)
    frame = spine_summary().model_dump(mode="json") | {"step": "back_stance"}
    assert c.post("/sessions/spine", json={"profile_id": pid, "summary": frame}, headers=UI).status_code == 422
    assert c.post("/sessions/spine", json={"profile_id": 999, "summary": spine_summary().model_dump(mode="json")},
                  headers=UI).status_code == 404


def test_body_session_and_coach_memory(env):
    c, msgs = env
    pid = make_profile(c)
    sid = c.post("/sessions/body", json={"profile_id": pid, **BODY}, headers=UI).json()["session_id"]
    assert c.get(f"/sessions/{sid}").json()["coach"]["headline"] == "Your right knee caves in."
    advice = c.post("/coach", json={"mode": "badminton", "flags": [KNEE], "profile_id": pid}, headers=UI).json()
    assert advice["history_used"] == 1
    payload = json.loads(msgs.calls[-1]["messages"][0]["content"])
    assert "Knee caves in on lunges" in payload["history"][0]
    # Without a profile, nothing from history is sent.
    c.post("/coach", json={"mode": "badminton", "flags": [KNEE]}, headers=UI)
    assert "history" not in json.loads(msgs.calls[-1]["messages"][0]["content"])


def test_coach_answers_are_saved_to_the_owning_session_only(env):
    c, _ = env
    a, b = make_profile(c, "Aisha"), make_profile(c, "Ben")
    sid = c.post("/sessions/body", json={"profile_id": a, **BODY}, headers=UI).json()["session_id"]
    ask = {"question": "Why?", "mode": "badminton", "flags": [KNEE], "session_id": sid}
    c.post("/coach/ask", json={**ask, "profile_id": b}, headers=UI)
    assert len(c.get(f"/sessions/{sid}").json()["reports"]) == 1
    c.post("/coach/ask", json={**ask, "profile_id": a}, headers=UI)
    assert [r["kind"] for r in c.get(f"/sessions/{sid}").json()["reports"]] == ["body_summary", "coach_answer"]


def test_delete_profile_removes_everything(env):
    c, _ = env
    pid = make_profile(c)
    sid = save_scan(c, pid)
    r = c.delete(f"/profiles/{pid}", headers=UI)
    assert r.json() == {"deleted_sessions": 1, "deleted_reports": 1}
    assert c.get(f"/sessions/{sid}").status_code == 404
    assert c.get("/search", params={"q": "spine"}).json() == []
    assert c.get("/history/status").json() == {"enabled": True, "profiles": 0, "text_search": True,
                                               "shape_vectors": 0, "report_vectors": 0}


def test_storage_off_answers_503_and_page_is_served(tmp_path):
    c = TestClient(create_app(Pipeline(lambda _: None, TH)))
    assert c.get("/history/status").json() == {"enabled": False}
    assert c.get("/profiles").status_code == 503
    assert c.get("/history/").status_code == 200
