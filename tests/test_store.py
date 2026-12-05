"""SQLite store: profiles, spine and body sessions, bones, statuses, conditions, reports, vectors."""
import sqlite3

import numpy as np
import pytest

from spine_service.store import SCHEMA_VERSION, Store
from tests.fakes import spine_summary


@pytest.fixture
def store(tmp_path):
    s = Store(tmp_path / "cuelab.db")
    yield s
    s.close()


def test_profiles_are_created_listed_and_unique_by_name(store):
    a = store.create_profile("Aisha", birth_year=2001, sex="female", height_cm=160)
    store.create_profile("Ben")
    assert [p["name"] for p in store.list_profiles()] == ["Aisha", "Ben"]
    assert store.get_profile(a["id"])["height_cm"] == 160
    with pytest.raises(ValueError):
        store.create_profile("aisha")  # case-insensitive


def test_spine_session_keeps_bones_statuses_conditions_and_the_full_summary(store):
    pid = store.create_profile("Aisha")["id"]
    summary = spine_summary(lateral=4.0, scoliosis="possible", angle=12.0)
    sid = store.save_spine(pid, summary)
    s = store.get_session(sid)
    assert s["kind"] == "spine" and s["profile_id"] == pid and s["quality_ok"]
    assert s["bones"]["T1"] == [2.0, 0.0, 4.0] and len(s["bones"]) == 17
    assert s["regions"]["neck"] == {"status": "normal", "confidence": 0.9, "angles": {"forward_deg": 10.0}}
    sco = s["conditions"]["scoliosis"]
    assert sco["level"] == "possible" and sco["angle_deg"] == 12.0 and sco["curves"][0]["direction"] == "right"
    assert s["summary"] == summary.model_dump(mode="json")


def test_body_session_and_reports(store):
    pid = store.create_profile("Ben")["id"]
    sid = store.save_body(pid, mode="badminton", flags=[{"rule": "knee", "title": "Knee caved in"}],
                          answers={"age": 30}, stats={"reps": 10}, coach={"headline": "Watch your knee"})
    rid = store.add_report(sid, "body_summary", "Body check: knee caved in.")
    s = store.get_session(sid)
    assert s["mode"] == "badminton" and s["flags"][0]["title"] == "Knee caved in" and s["coach"]["headline"]
    assert s["reports"] == [{"id": rid, "kind": "body_summary", "text": "Body check: knee caved in.",
                             "created_at": s["reports"][0]["created_at"]}]
    assert store.reports_by_ids([rid])[rid]["session_id"] == sid


def test_sessions_list_newest_first_with_condition_levels(store):
    pid = store.create_profile("Aisha")["id"]
    old = store.save_spine(pid, spine_summary(), created_at="2026-01-01T00:00:00Z")
    new = store.save_spine(pid, spine_summary(scoliosis="likely", angle=24.0), created_at="2026-02-01T00:00:00Z")
    rows = store.list_sessions(pid)
    assert [r["id"] for r in rows] == [new, old]
    assert rows[0]["levels"]["scoliosis"] == "likely"


def test_unknown_profile_is_rejected(store):
    with pytest.raises(KeyError):
        store.save_spine(999, spine_summary())


def test_vectors_round_trip_and_profile_delete_wipes_everything(store):
    pid = store.create_profile("Aisha")["id"]
    keep = store.create_profile("Ben")["id"]
    sid = store.save_spine(pid, spine_summary())
    rid = store.add_report(sid, "spine_summary", "text")
    other = store.save_spine(keep, spine_summary())
    store.put_vector("spine_shape", sid, np.arange(4, dtype=np.float32))
    store.put_vector("report_text", rid, np.ones(3, dtype=np.float32))
    store.put_vector("spine_shape", other, np.zeros(4, dtype=np.float32))
    assert dict(store.vectors("spine_shape"))[sid].tolist() == [0, 1, 2, 3]

    gone = store.delete_profile(pid)
    assert gone == {"sessions": [sid], "reports": [rid]}
    assert store.get_profile(pid) is None and store.list_sessions(pid) == []
    assert [i for i, _ in store.vectors("spine_shape")] == [other]
    assert list(store.vectors("report_text")) == []
    with pytest.raises(KeyError):
        store.get_session(sid)


def test_schema_version_is_recorded(tmp_path):
    Store(tmp_path / "x.db").close()
    with sqlite3.connect(tmp_path / "x.db") as db:
        assert db.execute("PRAGMA user_version").fetchone()[0] == SCHEMA_VERSION
