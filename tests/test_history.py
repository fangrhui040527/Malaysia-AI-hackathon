"""History service: SQLite + FAISS shape and text indexes, report text, coach context."""
import pytest

from spine_service.history import History, SearchOff
from spine_service.reports import body_report, spine_report
from tests.fakes import WordEmbedder, spine_summary
from tests.test_wording import assert_plain

BODY = {"mode": "badminton", "answers": {"age": 30, "pain": ["knee_L"]}, "stats": {"reps": 10},
        "flags": [{"rule": "knee_valgus", "level": "check", "title": "Knee caved in", "count": 7, "outOf": 10,
                   "bones": ["femur_L"]}],
        "coach": {"headline": "Your left knee caves in on lunges.", "exercises": [{"id": "clamshell"}]}}


@pytest.fixture
def history(tmp_path):
    h = History.open(tmp_path, WordEmbedder())
    yield h
    h.close()


def test_spine_report_reads_like_a_summary():
    text = spine_report(spine_summary(scoliosis="likely", angle=24.0), "2026-12-05T10:00:00Z")
    assert text.startswith("Spine scan on 2026-12-05.")
    assert "Sideways curve of the spine (scoliosis): check-up recommended, about 24°" in text
    assert "bulging to the right" in text and "Head held forward: within typical range" in text
    assert "Neck: within typical range (forward lean 10.0°)." in text
    assert_plain(text)


def test_body_report_lists_flags_pain_and_coach():
    text = body_report(BODY, "2026-12-05T10:00:00Z")
    assert "Body check (badminton) on 2026-12-05" in text
    assert "Knee caved in (check-up recommended, in 7 of 10 repetitions)" in text
    assert "Pain marked: left knee." in text
    sided = body_report({**BODY, "flags": [{**BODY["flags"][0], "side": "R"}]}, "2026-12-05T10:00:00Z")
    assert "Knee caved in (right side, check-up recommended, in 7 of 10 repetitions)" in sided
    assert "Your left knee caves in on lunges." in text
    named = body_report({**BODY, "coach": {"exercises": [{"id": "glute_bridge"}]}}, "2026-12-05T10:00:00Z")
    assert "Exercises suggested: Hip lift (glute bridge)." in named
    for t in (text, sided, named):
        assert_plain(t)


def test_saving_a_spine_scan_stores_report_and_both_vectors(history):
    pid = history.create_profile({"name": "Aisha"})["id"]
    saved = history.save_spine(pid, spine_summary(3.0))
    session = history.store.get_session(saved["session_id"])
    assert session["reports"][0]["kind"] == "spine_summary"
    assert history.shape.ntotal == 1 and history.text.ntotal == 1


def test_similar_scans_rank_by_shape_and_respect_scope(history):
    a = history.create_profile({"name": "Aisha"})["id"]
    b = history.create_profile({"name": "Ben"})["id"]
    me_now = history.save_spine(a, spine_summary(5.0))["session_id"]
    me_flat = history.save_spine(a, spine_summary(0.0))["session_id"]
    me_close = history.save_spine(a, spine_summary(4.5))["session_id"]
    other_close = history.save_spine(b, spine_summary(5.2))["session_id"]
    mine = history.similar(me_now, k=5, scope="mine")
    assert [r["session_id"] for r in mine] == [me_close, me_flat]
    everyone = history.similar(me_now, k=1, scope="all")
    assert everyone[0]["session_id"] == other_close and everyone[0]["same_profile"] is False


def test_search_by_meaning_within_a_profile(history):
    a = history.create_profile({"name": "Aisha"})["id"]
    b = history.create_profile({"name": "Ben"})["id"]
    history.save_spine(a, spine_summary(5.0, scoliosis="likely", angle=24.0))
    history.save_body(a, BODY)
    history.save_body(b, BODY)
    hits = history.search("knee caved in", profile_id=a, k=5)
    assert hits[0]["kind"] == "body_summary" and all(h["profile_id"] == a for h in hits)
    assert history.search("knee caved in", profile_id=None, k=5)[0]["kind"] == "body_summary"


def test_coach_context_prefers_relevant_reports_and_falls_back_to_recent(tmp_path):
    h = History.open(tmp_path / "with", WordEmbedder())
    pid = h.create_profile({"name": "Aisha"})["id"]
    h.save_spine(pid, spine_summary(5.0, scoliosis="likely", angle=24.0))
    h.save_body(pid, BODY)
    assert "Knee caved in" in h.context(pid, "knee caved in lunges", k=1)[0]
    h.close()
    off = History.open(tmp_path / "without", None)
    pid = off.create_profile({"name": "Ben"})["id"]
    off.save_body(pid, BODY)
    assert len(off.context(pid, "anything", k=3)) == 1
    with pytest.raises(SearchOff):
        off.search("knee", None, 3)
    off.close()


def test_coach_answers_become_searchable_reports(history):
    pid = history.create_profile({"name": "Aisha"})["id"]
    sid = history.save_body(pid, BODY)["session_id"]
    history.add_coach_answer(sid, "Why does my knee cave in?", "Weak hip muscles let the knee drift inward.")
    assert history.search("hip muscles", pid, 1)[0]["kind"] == "coach_answer"


def test_deleting_a_profile_removes_its_vectors(history):
    a = history.create_profile({"name": "Aisha"})["id"]
    b = history.create_profile({"name": "Ben"})["id"]
    history.save_spine(a, spine_summary(3.0))
    kept = history.save_spine(b, spine_summary(3.0))["session_id"]
    history.delete_profile(a)
    assert history.shape.ntotal == 1 and history.text.ntotal == 1
    assert history.similar(kept, 5, "all") == []


def test_indexes_rebuild_from_sqlite_when_files_are_lost(tmp_path):
    h = History.open(tmp_path, WordEmbedder())
    pid = h.create_profile({"name": "Aisha"})["id"]
    h.save_spine(pid, spine_summary(3.0))
    h.save_body(pid, BODY)
    h.close()
    for f in (tmp_path / "faiss").glob("*.index"):
        f.unlink()
    again = History.open(tmp_path, WordEmbedder())
    assert again.shape.ntotal == 1 and again.text.ntotal == 2
    again.close()


def test_reports_saved_before_the_embedder_existed_get_indexed_later(tmp_path):
    h = History.open(tmp_path, None)
    pid = h.create_profile({"name": "Aisha"})["id"]
    h.save_body(pid, BODY)
    h.close()
    later = History.open(tmp_path, WordEmbedder())
    assert later.text.ntotal == 1 and later.search("knee", pid, 1)
    later.close()


def test_status(history):
    history.create_profile({"name": "Aisha"})
    assert history.status() == {"profiles": 1, "text_search": True, "shape_vectors": 0, "report_vectors": 0}
