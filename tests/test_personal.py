"""Each scan's own Hi3D 3D spine: free quote, approval, polling, download, failures, restart, delete."""
import pytest

from spine_service.hi3d import Hi3DNotConnected
from spine_service.history import History
from spine_service.personal import MODEL_TYPE, VIEWS, PersonalSpine, PersonalSpineError
from tests.fakes import spine_summary

PNG = b"\x89PNG\r\n\x1a\n" + b"x" * 64
GLB = b"glTF" + b"\x00" * 64


class FakeHi3D:
    """Just the tool calls the personal spine uses, with MCP-shaped results."""

    def __init__(self):
        self.calls, self.task_status, self.connected = [], "running", True

    def call_tool(self, name, args):
        if not self.connected:
            raise Hi3DNotConnected("Hi3D is not connected")
        self.calls.append((name, args))
        if name == "upload_input":
            return {"structuredContent": {"file_token": f"file_{len(self.calls)}"}}
        if name == "quote_generation":
            if not args.get("file_tokens"):
                return {"structuredContent": {"code": "INPUT_REJECTED", "message": "needs pictures"}, "isError": True}
            return {"structuredContent": {"quote_id": "quote_1", "estimated_points": 30, "available_points": 1067,
                                          "can_submit": True, "expires_at": "2099-01-01T00:00:00Z"}}
        if name == "create_generation":
            return {"structuredContent": {"task_id": "task_9", "status": "queued"}}
        if name == "get_task":
            if self.task_status == "succeeded":
                return {"structuredContent": {"status": "succeeded", "progress": 100, "next_poll_after": 10,
                                              "model_page_url": "https://www.hi3d.ai/3d-model/task_9", "assets": [
                    {"name": "0.webp", "format": "WEBP", "url": "https://cdn.example/cover.webp"},
                    {"name": "GLB0.glb", "format": "GLB", "url": "https://cdn.example/target/model/original/GLB0.glb"},
                    {"name": "GLB0.glb", "format": "GLB", "url": "https://cdn.example/target/preview/model/original/GLB0.glb"},
                ]}}
            if self.task_status == "failed":
                return {"structuredContent": {"status": "failed", "error": {"message": "generation failed"}}}
            return {"structuredContent": {"status": "running", "progress": 40, "next_poll_after": 10}}
        raise AssertionError(name)


@pytest.fixture
def env(tmp_path):
    history = History.open(tmp_path, None)
    pid = history.create_profile({"name": "Aisha"})["id"]
    sid = history.save_spine(pid, spine_summary(5.0))["session_id"]
    hi3d, fetched = FakeHi3D(), []
    personal = PersonalSpine(history.store, hi3d, tmp_path / "personal",
                             fetch=lambda url: fetched.append(url) or GLB)
    yield personal, hi3d, history, pid, sid, fetched
    history.close()


def names(hi3d):
    return [n for n, _ in hi3d.calls]


def test_quote_uploads_four_views_in_order_and_asks_the_price(env):
    personal, hi3d, *_, sid, _ = env
    q = personal.quote(sid, [PNG] * 4)
    assert names(hi3d) == ["upload_input"] * 4 + ["quote_generation"]
    args = hi3d.calls[-1][1]
    assert args["file_tokens"] == ["file_1", "file_2", "file_3", "file_4"]
    assert (args["version"], args["model_type"], args["generation_type"]) == ("v3.0", MODEL_TYPE, "model_only")
    assert args["license"] == "private"
    assert q == {"status": "quoted", "points": 30, "available_points": 1067, "can_submit": True}
    assert VIEWS == ("front", "back", "left", "right")


@pytest.mark.parametrize("images", [[PNG] * 3, [PNG] * 3 + [b"GIF89a"], [PNG] * 3 + [PNG + b"x" * (21 * 1024 * 1024)]])
def test_quote_rejects_wrong_pictures(env, images):
    personal, hi3d, *_, sid, _ = env
    with pytest.raises(PersonalSpineError):
        personal.quote(sid, images)
    assert hi3d.calls == []


def test_approving_needs_the_current_quote_and_sends_confirmed(env):
    personal, hi3d, *_, sid, _ = env
    with pytest.raises(PersonalSpineError):
        personal.approve(sid, "quote_1")  # nothing quoted yet
    personal.quote(sid, [PNG] * 4)
    with pytest.raises(PersonalSpineError):
        personal.approve(sid, "some_other_quote")
    out = personal.approve(sid, "quote_1")
    assert hi3d.calls[-1] == ("create_generation", {"quote_id": "quote_1", "confirmed": True})
    assert out["status"] == "running"
    with pytest.raises(PersonalSpineError):
        personal.approve(sid, "quote_1")  # never charged twice
    with pytest.raises(PersonalSpineError):
        personal.quote(sid, [PNG] * 4)  # one model per scan


def test_polling_then_download_of_the_full_model(env):
    personal, hi3d, *_, sid, fetched = env
    personal.quote(sid, [PNG] * 4)
    personal.approve(sid, "quote_1")
    assert personal.step(sid)["progress"] == 40
    hi3d.task_status = "succeeded"
    row = personal.step(sid)
    assert row["status"] == "ready" and row["model_page_url"].endswith("task_9")
    assert fetched == ["https://cdn.example/target/model/original/GLB0.glb"]  # not the preview
    assert personal.file_path(sid).read_bytes() == GLB
    assert personal.get(sid)["status"] == "ready"


def test_hi3d_failure_is_recorded_with_a_message(env):
    personal, hi3d, *_, sid, _ = env
    personal.quote(sid, [PNG] * 4)
    personal.approve(sid, "quote_1")
    hi3d.task_status = "failed"
    row = personal.step(sid)
    assert row["status"] == "failed" and "generation failed" in row["error"]


def test_a_download_that_is_not_a_glb_fails_safely(env):
    personal, hi3d, history, pid, sid, _ = env
    personal.fetch = lambda url: b"<html>expired</html>"
    personal.quote(sid, [PNG] * 4)
    personal.approve(sid, "quote_1")
    hi3d.task_status = "succeeded"
    assert personal.step(sid)["status"] == "failed"
    assert not personal.file_path(sid).exists()


def test_quote_errors_and_logins_surface(env):
    personal, hi3d, *_, sid, _ = env
    hi3d.connected = False
    with pytest.raises(Hi3DNotConnected):
        personal.quote(sid, [PNG] * 4)


def test_only_saved_spine_scans_qualify(env):
    personal, hi3d, history, pid, _, _ = env
    body = history.save_body(pid, {"mode": "tennis", "flags": [], "answers": {}, "stats": {}})["session_id"]
    for bad in (body, 999):
        with pytest.raises(PersonalSpineError):
            personal.quote(bad, [PNG] * 4)


def test_running_jobs_are_found_again_after_a_restart(env, tmp_path):
    personal, hi3d, history, pid, sid, _ = env
    personal.quote(sid, [PNG] * 4)
    personal.approve(sid, "quote_1")
    again = PersonalSpine(history.store, hi3d, tmp_path / "personal", fetch=lambda url: GLB)
    assert again.pending() == [sid]


def test_deleting_the_profile_deletes_the_model_file(env):
    personal, hi3d, history, pid, sid, _ = env
    personal.quote(sid, [PNG] * 4)
    personal.approve(sid, "quote_1")
    hi3d.task_status = "succeeded"
    personal.step(sid)
    history.delete_profile(pid)
    assert not personal.file_path(sid).exists() and personal.get(sid) is None
