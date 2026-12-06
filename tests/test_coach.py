"""Claude coach: template fallback, sanitizing of model output, routes and origin checks, against a fake client."""
import json
import re
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from spine_service import coach as coach_mod
from spine_service.app import create_app
from spine_service.coach import MODEL, AskRequest, Coach, CoachRequest, template_advice
from spine_service.pipeline import Pipeline
from tests.test_wording import assert_plain
from spine_service.status import DEFAULT_THRESHOLDS, load_thresholds

ORIGIN = {"origin": "http://127.0.0.1:5173"}
CONTRACT = Path(coach_mod.__file__).parent / "static/body/contract.js"

KNEE = {
    "rule": "lunge.knee_valgus", "level": "check", "side": "R", "bones": ["patella_R", "tibia_R", "femur_R"],
    "metric": "knee_valgus_R", "value": 16, "threshold": 15, "count": 7, "outOf": 10, "unit": "°",
    "title": "Knee caves in on lunges", "cue": "Knee in! Push it out over your toes.",
    "evidence": ["ISB2005", "PMC7557696"], "outlook": "knee_valgus",
}
ANKLE = {
    "rule": "lunge.ankle_roll", "level": "watch", "side": "R", "bones": ["fibula_R", "foot_R"],
    "metric": "ankle_roll_R", "value": 14, "threshold": 12, "count": 4, "outOf": 10, "unit": "°",
    "title": "Ankle tips outward", "evidence": ["PMC5485309"], "outlook": "ankle_roll", "confidence": "low",
}


def req(**kw):
    return CoachRequest(**{"mode": "badminton", "age": 30, "flags": [KNEE, ANKLE], **kw})


class FakeMessages:
    def __init__(self, text=None, stop_reason="end_turn", error=None):
        self.text, self.stop_reason, self.error, self.calls = text, stop_reason, error, []

    def create(self, **kw):
        self.calls.append(kw)
        if self.error:
            raise self.error
        content = [SimpleNamespace(type="text", text=self.text)] if self.text is not None else []
        return SimpleNamespace(stop_reason=self.stop_reason, content=content)


def fake_client(**kw):
    msgs = FakeMessages(**kw)
    return SimpleNamespace(messages=msgs), msgs


def advice_json(**over):
    base = {
        "headline": "Your right knee caves in on most lunges.",
        "bones": [
            {"bone": "patella_R", "why": "The kneecap takes the twist.", "evidence_ids": ["ISB2005", "MadeUp2099"]},
            {"bone": "L5", "why": "Not flagged, must be dropped.", "evidence_ids": []},
        ],
        "outlook": {"keep": ["Groups who keep it load the ligaments more."], "fix": ["Hip strength shares the load."],
                    "caveat": "Group patterns, not a prediction."},
        "exercises": [{"id": "glute_bridge", "why": "Hip strength."}, {"id": "deadlift_max", "why": "Not allowed."}],
        "red_flag": False,
        "refer_text": "",
    }
    base.update(over)
    return json.dumps(base)


@pytest.fixture(autouse=True)
def no_key(monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    monkeypatch.delenv("ANTHROPIC_AUTH_TOKEN", raising=False)


def test_template_without_key():
    c = Coach()
    assert c.status() == {"claude": False, "model": MODEL}
    out = c.advise(req())
    assert out.source == "template"
    assert out.headline == "Knee caves in on lunges: in 7 of 10 repetitions."
    assert [b.bone for b in out.bones][:3] == ["patella_R", "tibia_R", "femur_R"]
    assert any("roughly" in b.why for b in out.bones if b.bone == "fibula_R")
    assert out.bones[0].why == "Knee caves in on lunges (16°, typical limit 15°, in 7 of 10 repetitions)."
    ids = [e.id for e in out.exercises]
    assert 1 <= len(ids) <= 4 and "lateral_band_walk" in ids
    assert out.outlook.keep and out.outlook.fix and "not a prediction" in out.outlook.caveat
    for text in [out.headline, out.outlook.caveat, *(b.why for b in out.bones), *(e.why for e in out.exercises)]:
        assert_plain(text)
    assert_plain(Coach().ask(AskRequest(question="Why?", mode="badminton", flags=[KNEE])).answer)
    assert template_advice(CoachRequest(mode="badminton")).headline == "No findings in this session."


def test_ai_instructions_ask_for_findings_not_flags():
    from spine_service.coach import SYSTEM_RULES
    assert 'Never write "flag"' in SYSTEM_RULES and '"check-up recommended"' in SYSTEM_RULES
    assert "term once in brackets" in SYSTEM_RULES


def test_template_no_flags_and_kids_words():
    out = template_advice(CoachRequest(mode="kids", age=9))
    assert out.headline == "Nice work! Nothing to fix today."
    assert out.exercises == []
    assert out.outlook.caveat.startswith("This is what usually happens")


def test_template_red_flag_hides_exercises():
    out = template_advice(req(safety={"red_flags": {"numbness": True}}))
    assert out.red_flag and out.exercises == [] and "doctor or physiotherapist" in out.refer_text


def test_template_pain_text():
    out = template_advice(req(pain=["knee_R"]))
    assert "knee (right)" in out.refer_text


def test_claude_path_is_sanitized():
    client, msgs = fake_client(text=advice_json())
    out = Coach(client).advise(req())
    assert out.source == "claude" and out.model == MODEL
    assert [b.bone for b in out.bones] == ["patella_R"], "bones outside the flags are dropped"
    assert out.bones[0].evidence_ids == ["ISB2005"], "unknown evidence ids are dropped"
    assert [e.id for e in out.exercises] == ["glute_bridge"], "exercises outside the allowed list are dropped"
    call = msgs.calls[0]
    assert call["model"] == MODEL == "claude-haiku-5-5" and call["output_config"]["effort"] == "medium"
    assert "fallbacks" not in call and "betas" not in call
    assert call["output_config"]["format"]["type"] == "json_schema"
    assert call["system"][0]["cache_control"] == {"type": "ephemeral"}
    payload = json.loads(call["messages"][0]["content"])
    assert "lateral_band_walk" in payload["allowed_exercise_ids"]
    assert "image" not in payload and "landmarks" not in payload


def test_claude_conditions_filter_allowed_ids():
    client, msgs = fake_client(text=advice_json())
    out = Coach(client).advise(req(safety={"conditions": {"pregnancy": True}}))
    payload = json.loads(msgs.calls[0]["messages"][0]["content"])
    assert "glute_bridge" not in payload["allowed_exercise_ids"]
    # The model's only allowed-looking pick was filtered, so the template picks fill in.
    assert out.exercises and all(e.id in payload["allowed_exercise_ids"] for e in out.exercises)


def test_claude_red_flag_forces_no_exercises():
    client, _ = fake_client(text=advice_json())
    out = Coach(client).advise(req(safety={"red_flags": {"rest_pain": True}}))
    assert out.red_flag and out.exercises == [] and out.refer_text


@pytest.mark.parametrize("kw", [
    {"text": advice_json(), "stop_reason": "refusal"},
    {"text": "{not json", "stop_reason": "end_turn"},
    {"text": json.dumps({"headline": "missing fields"})},
    {"error": RuntimeError("network down")},
    {"text": None},
])
def test_failures_fall_back_to_template(kw):
    client, _ = fake_client(**kw)
    assert Coach(client).advise(req()).source == "template"


def test_ask_template_and_claude():
    ask = AskRequest(question="Why my knee?", bone="patella_R", mode="badminton", flags=[KNEE, ANKLE])
    t = Coach().ask(ask)
    assert t.source == "template" and "Knee caves in on lunges" in t.answer and "Ankle" not in t.answer
    client, msgs = fake_client(text="  Because the knee twists.  ")
    a = Coach(client).ask(ask)
    assert a.source == "claude" and a.answer == "Because the knee twists."
    assert "format" not in msgs.calls[0]["output_config"]
    sent = json.loads(msgs.calls[0]["messages"][0]["content"])
    assert [f["rule"] for f in sent["flags"]] == ["lunge.knee_valgus"]
    client, _ = fake_client(error=TimeoutError())
    assert Coach(client).ask(ask).source == "template"


def make_app(coach=None):
    app = create_app(Pipeline(lambda _: None, load_thresholds(DEFAULT_THRESHOLDS)), coach=coach or Coach())
    return TestClient(app, base_url="http://127.0.0.1:5173")


def test_routes():
    client, _ = fake_client(text=advice_json())
    with make_app(Coach(client)) as c:
        assert c.get("/coach/status").json() == {"claude": True, "model": MODEL}
        body = {"mode": "badminton", "age": 30, "flags": [KNEE]}
        r = c.post("/coach", json=body, headers=ORIGIN)
        assert r.status_code == 200 and r.json()["source"] == "claude"
        r = c.post("/coach/ask", json={"question": "Why?", "mode": "badminton", "flags": [KNEE]}, headers=ORIGIN)
        assert r.status_code == 200 and r.json()["source"] == "claude"


def test_routes_refuse_other_origins_and_extra_fields():
    with make_app() as c:
        body = {"mode": "badminton", "flags": [KNEE]}
        assert c.post("/coach", json=body).status_code == 403
        assert c.post("/coach", json=body, headers={"origin": "https://evil.example"}).status_code == 403
        assert c.post("/coach/ask", json={"question": "x", "mode": "badminton"}).status_code == 403
        assert c.post("/coach", json={**body, "image": "data:image/jpeg;base64,AAAA"}, headers=ORIGIN).status_code == 422
        flag_with_landmarks = {**KNEE, "landmarks": [[0.1, 0.2]]}
        assert c.post("/coach", json={"mode": "badminton", "flags": [flag_with_landmarks]}, headers=ORIGIN).status_code == 422
        assert c.post("/coach", json={"mode": "golf"}, headers=ORIGIN).status_code == 422
        assert c.post("/coach", json={"mode": "posture", "pain": ["tail"]}, headers=ORIGIN).status_code == 422
        r = c.post("/coach", json=body, headers=ORIGIN)
        assert r.status_code == 200 and r.json()["source"] == "template"


def test_modes_and_pain_regions_match_contract():
    js = CONTRACT.read_text(encoding="utf-8")
    modes_block = js[js.index("export const MODES"):]
    modes_block = modes_block[:modes_block.index("};")]
    assert set(re.findall(r"^\s{2}(\w+):", modes_block, re.M)) == set(coach_mod.MODES)
    pain_block = js[js.index("export const PAIN_REGIONS"):]
    pain_block = pain_block[:pain_block.index("};")]
    assert set(re.findall(r"^\s{2}(\w+):", pain_block, re.M)) == set(coach_mod.PAIN_REGIONS)


def test_system_prompt_has_tables():
    p = coach_mod.system_prompt()
    assert "EVIDENCE" in p and "ISB2005" in p and "lateral_band_walk" in p and "lunge.knee_valgus" in p


def test_ui_files_revalidate():
    with make_app() as c:
        assert c.get("/body/app.js").headers["cache-control"] == "no-cache"


def test_root_opens_sign_in():
    with make_app() as c:
        r = c.get("/", follow_redirects=False)
        assert r.status_code in (302, 307) and r.headers["location"] == "/app/"
        page = c.get("/app/")
        assert page.status_code == 200 and "Sign in" in page.text
