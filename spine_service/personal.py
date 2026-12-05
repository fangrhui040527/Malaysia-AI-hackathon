"""Each saved spine scan's own 3D spine, made by Hi3D.

The browser takes four pictures of the standard spine posed to the scan (front, back, left, right: the same
views the standard spine was made from) and the service sends them to Hi3D. Asking the price is free; the paid
step runs only after the person approves that price (Hi3D's rule: create_generation with confirmed=true only
after the user confirms the quote). The finished model is downloaded to data/personal/<session_id>.glb.
No picture of the person is ever sent: the pictures show the standard model."""
import base64
import logging
import ssl
import threading
import time
from pathlib import Path

import httpx
import truststore

from spine_service.hi3d import Hi3DError
from spine_service.store import Store

log = logging.getLogger(__name__)
VIEWS = ("front", "back", "left", "right")  # picture order, as in the standard spine's source images
VERSION, MODEL_TYPE, GENERATION = "v3.0", "quality", "model_only"  # "Good" quality, shape only: 30 points
MAX_IMAGE_BYTES = 20 * 1024 * 1024   # Hi3D's limit per picture
MAX_MODEL_BYTES = 200 * 1024 * 1024  # Hi3D's model size limit
DONE, FAILED = {"succeeded", "success", "completed"}, {"failed", "error", "cancelled", "canceled", "expired"}
POLL_MIN_S, POLL_MAX_S, GIVE_UP_S = 5, 60, 45 * 60


class PersonalSpineError(Exception):
    """A request that cannot go ahead (wrong scan, state or pictures). Message is safe to show."""


def _result(out: dict, key: str) -> dict:
    """structuredContent of an MCP tool result, or Hi3DError with Hi3D's own message."""
    s = out.get("structuredContent") or {}
    if out.get("isError") or key not in s:
        raise Hi3DError(f"Hi3D: {s.get('message') or s.get('code') or 'unexpected reply'}")
    return s


def _default_fetch(url: str) -> bytes:
    with httpx.Client(verify=truststore.SSLContext(ssl.PROTOCOL_TLS_CLIENT), timeout=120,
                      follow_redirects=True) as client, client.stream("GET", url) as r:
        r.raise_for_status()
        data = bytearray()
        for chunk in r.iter_bytes():
            data.extend(chunk)
            if len(data) > MAX_MODEL_BYTES:
                raise ValueError("model too large")
        return bytes(data)


class PersonalSpine:
    def __init__(self, store: Store, hi3d, folder, fetch=_default_fetch):
        self.store, self.hi3d, self.folder, self.fetch = store, hi3d, Path(folder), fetch
        self.lock = threading.RLock()
        self.threads: dict[int, threading.Thread] = {}

    def file_path(self, session_id: int) -> Path:
        return self.folder / f"{session_id}.glb"

    def get(self, session_id: int) -> dict | None:
        return self.store.get_personal(session_id)

    def _spine_session(self, session_id: int) -> dict:
        try:
            s = self.store.get_session(session_id)
        except KeyError:
            raise PersonalSpineError("No such saved scan")
        if s["kind"] != "spine":
            raise PersonalSpineError("Only spine scans get their own 3D spine")
        return s

    # ---------- free: price ----------
    def quote(self, session_id: int, images: list[bytes]) -> dict:
        self._spine_session(session_id)
        if len(images) != len(VIEWS):
            raise PersonalSpineError(f"Send {len(VIEWS)} pictures: {', '.join(VIEWS)}")
        for img in images:
            if not img.startswith(b"\x89PNG\r\n\x1a\n") or len(img) > MAX_IMAGE_BYTES:
                raise PersonalSpineError("Pictures must be PNG files under 20 MB")
        with self.lock:
            row = self.get(session_id)
            if row and row["status"] in ("running", "ready"):
                raise PersonalSpineError("This scan already has its own 3D spine")
            tokens = [_result(self.hi3d.call_tool("upload_input", {
                "image_base64": base64.b64encode(img).decode(), "mime_type": "image/png"}), "file_token")["file_token"]
                for img in images]
            q = _result(self.hi3d.call_tool("quote_generation", {
                "version": VERSION, "model_type": MODEL_TYPE, "generation_type": GENERATION,
                "file_tokens": tokens, "license": "private"}), "quote_id")
            self.store.put_personal(session_id, status="quoted", quote_id=q["quote_id"],
                                    points=q.get("estimated_points"), error=None)
        return {"status": "quoted", "points": q.get("estimated_points"), "available_points": q.get("available_points"),
                "can_submit": bool(q.get("can_submit", True))}

    # ---------- paid: only after the person approved this price ----------
    def approve(self, session_id: int, quote_id: str) -> dict:
        self._spine_session(session_id)
        with self.lock:
            row = self.get(session_id)
            if not row or row["status"] != "quoted":
                raise PersonalSpineError("Ask for the price first" if not row or row["status"] == "failed"
                                         else "This scan already has its own 3D spine")
            if row["quote_id"] != quote_id:
                raise PersonalSpineError("That price is out of date; ask again")
            task = _result(self.hi3d.call_tool("create_generation", {"quote_id": quote_id, "confirmed": True}),
                           "task_id")
            self.store.put_personal(session_id, status="running", task_id=task["task_id"], progress=0)
        return {"status": "running"}

    # ---------- waiting for Hi3D ----------
    def step(self, session_id: int) -> dict:
        """One look at the Hi3D task; downloads the model when it is done."""
        row = self.get(session_id)
        if not row or row["status"] != "running":
            return row
        t = _result(self.hi3d.call_tool("get_task", {"task_id": row["task_id"]}), "status")
        status = str(t["status"]).lower()
        if status in FAILED:
            err = t.get("error")
            msg = err.get("message") if isinstance(err, dict) else err
            self.store.put_personal(session_id, status="failed", error=f"Hi3D could not make it: {msg or status}")
        elif status in DONE:
            self._download(session_id, t)
        else:
            self.store.put_personal(session_id, progress=int(t.get("progress") or 0))
        return self.get(session_id)

    def _download(self, session_id: int, task: dict):
        glbs = [a for a in task.get("assets") or [] if str(a.get("format", "")).upper() == "GLB" and a.get("url")]
        full = [a for a in glbs if "/preview/" not in a["url"]] or glbs  # the full model, not the web preview
        if not full:
            self.store.put_personal(session_id, status="failed", error="Hi3D finished but sent no 3D file")
            return
        try:
            data = self.fetch(full[0]["url"])
            if not data.startswith(b"glTF"):
                raise ValueError("not a GLB file")
        except (httpx.HTTPError, ValueError) as exc:
            log.warning("Personal spine download failed: %s", exc)
            self.store.put_personal(session_id, status="failed", error="The finished 3D spine could not be downloaded")
            return
        self.folder.mkdir(parents=True, exist_ok=True)
        tmp = self.file_path(session_id).with_suffix(".part")
        tmp.write_bytes(data)
        tmp.replace(self.file_path(session_id))
        self.store.put_personal(session_id, status="ready", progress=100, model_page_url=task.get("model_page_url"))

    def pending(self) -> list[int]:
        return self.store.personal_with_status("running")

    def watch(self, session_id: int):
        """Background thread that keeps checking until the model is ready or failed."""
        with self.lock:
            if session_id in self.threads and self.threads[session_id].is_alive():
                return
            thread = threading.Thread(target=self._loop, args=(session_id,), daemon=True, name=f"hi3d-{session_id}")
            self.threads[session_id] = thread
            thread.start()

    def _loop(self, session_id: int):
        started, wait = time.time(), POLL_MIN_S
        while True:
            time.sleep(wait)
            try:
                row = self.step(session_id)
            except Hi3DError as exc:  # network blip or expired login: keep the job, try again later
                log.warning("Hi3D check failed for scan %s: %s", session_id, exc)
                wait = min(POLL_MAX_S, wait * 2)
                continue
            except Exception:
                log.exception("Personal spine job for scan %s stopped", session_id)
                return
            if not row or row["status"] != "running":
                return
            if time.time() - started > GIVE_UP_S:
                log.warning("Hi3D still busy with scan %s; will check again after a restart", session_id)
                return
            wait = POLL_MIN_S

    def resume(self):
        for sid in self.pending():
            self.watch(sid)
