"""Local request/reply inference transport. One frame in flight per client."""
import argparse
import base64
import re
import binascii
from io import BytesIO
import logging
from pathlib import Path
from typing import Annotated, Literal

import cv2
import numpy as np
from fastapi import FastAPI, HTTPException, Query, Request, WebSocket, WebSocketDisconnect
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, ValidationError

from spine_service.coach import (MODES, PAIN_REGIONS, AskRequest, AskResponse, Coach, CoachAdvice, CoachRequest,
                                 CoachResponse, FlagIn, Safety)
from spine_service.contract import SessionId, SpinalStatus
from spine_service.hi3d import Hi3DClient, Hi3DError, Hi3DNotConnected
from spine_service.embedder import load_embedder
from spine_service.history import DEFAULT_DATA_DIR, History, SearchOff
from spine_service.personal import PersonalSpine, PersonalSpineError
from spine_service.pipeline import Pipeline
from spine_service.summary import summarize
from spine_service.scan_explanation import ScanExplanation, ScanFinding, explain_finding

UI_ORIGINS = [f"http://{host}:{port}" for host in ("localhost", "127.0.0.1") for port in (5173, 3000, 8001)]
# Opt-in (--tunnel): Cloudflare quick-tunnel pages, so a phone can use this machine's service over HTTPS.
TUNNEL_ORIGIN_RE = r"https://[a-z0-9-]+\.trycloudflare\.com"
# Pages the Hi3D login may return to (/hi3d/connect?next=...): CueLab's own pages, no query or other site.
HI3D_RETURN_RE = re.compile(r"/(?:app|scan|body|history)/(?:[A-Za-z0-9_-]+\.html)?")
HI3D_RETURN_COOKIE = "cuelab_hi3d_return"
MAX_IMAGE_BYTES = 2 * 1024 * 1024
MAX_MESSAGE_BYTES = 3 * 1024 * 1024
MAX_IMAGE_PIXELS = 1920 * 1080
log = logging.getLogger(__name__)


class FrameIn(BaseModel):
    session_id: SessionId
    step: Literal["front_stance", "side_stance", "back_stance", "forward_bend", "shoulder_abduction", "walking",
                  "side_bend_left", "side_bend_right"]
    timestamp_ms: int = Field(ge=0, strict=True)
    image_b64: str = Field(min_length=1, max_length=(MAX_IMAGE_BYTES + 2) // 3 * 4)
    trunk_rotation_deg: float | None = Field(default=None, ge=-45.0, le=45.0, allow_inf_nan=False)


class ProfileIn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=60)
    birth_year: int | None = Field(default=None, ge=1900, le=2100)
    sex: Literal["female", "male", "other"] | None = None
    height_cm: float | None = Field(default=None, ge=40, le=260)


class SpineSessionIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    profile_id: int = Field(ge=1)
    summary: SpinalStatus


class BodyAnswers(BaseModel):
    model_config = ConfigDict(extra="forbid")
    age: int | None = Field(default=None, ge=3, le=120)
    pain: list[Literal[PAIN_REGIONS]] = Field(default_factory=list, max_length=len(PAIN_REGIONS))
    safety: Safety = Field(default_factory=Safety)
    training_hours: float | None = Field(default=None, ge=0, le=60)
    simple: bool = False
    lang: Literal["en", "ms", "zh"] = "en"


class SavedCoach(CoachAdvice):
    source: str = Field(max_length=20)  # claude, template, or offline (the page's own fallback)
    model: str | None = Field(default=None, max_length=60)


class BodySessionIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    profile_id: int = Field(ge=1)
    mode: Literal[MODES]
    flags: list[FlagIn] = Field(default_factory=list, max_length=30)
    answers: BodyAnswers = Field(default_factory=BodyAnswers)
    stats: dict[str, float] = Field(default_factory=dict, max_length=20)
    coach: SavedCoach | None = None


class PersonalQuoteIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    # Base64 PNGs in VIEWS order (front, back, left, right); each picture at most 20 MB.
    images: list[Annotated[str, Field(min_length=8, max_length=(20 * 1024 * 1024 + 2) // 3 * 4)]] = Field(
        min_length=4, max_length=4)


class PersonalApproveIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    quote_id: str = Field(min_length=1, max_length=256)


def decode_jpeg(b64: str) -> np.ndarray:
    try:
        data = base64.b64decode(b64, validate=True)
        if not data or len(data) > MAX_IMAGE_BYTES:
            raise ValueError("empty or oversized image")
        with Image.open(BytesIO(data)) as header:
            width, height = header.size
            if header.format != "JPEG" or min(width, height) < 2 or width * height > MAX_IMAGE_PIXELS:
                raise ValueError("expected JPEG up to 1920x1080 pixels")
        image = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
        if image is None:
            raise ValueError("could not decode JPEG")
        return image
    except (binascii.Error, UnidentifiedImageError, OSError, cv2.error, Image.DecompressionBombError) as exc:
        raise ValueError("invalid JPEG") from exc


class ToolCall(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    arguments: dict = Field(default_factory=dict)


def create_app(pipeline: Pipeline, hi3d: Hi3DClient | None = None, coach: Coach | None = None,
               history: History | None = None, personal: PersonalSpine | None = None,
               allow_tunnel: bool = False) -> FastAPI:
    """`history` is the profile store; None (tests, or storage off) makes the history routes answer 503.
    `personal` makes each saved scan's own Hi3D 3D spine; None turns those routes off (503).
    `allow_tunnel` also trusts https://*.trycloudflare.com pages (phone testing)."""
    app = FastAPI(title="CueLab spine inference", version="1.0")
    hi3d = hi3d or Hi3DClient()
    coach = coach or Coach()
    tunnel_re = re.compile(TUNNEL_ORIGIN_RE) if allow_tunnel else None

    def origin_ok(origin: str | None) -> bool:
        return origin in UI_ORIGINS or bool(origin and tunnel_re and tunnel_re.fullmatch(origin))

    app.add_middleware(CORSMiddleware, allow_origins=UI_ORIGINS, allow_origin_regex=TUNNEL_ORIGIN_RE if allow_tunnel else None,
                       allow_methods=["GET", "POST", "DELETE"], allow_headers=["content-type"])

    @app.middleware("http")
    async def revalidate_ui_files(request: Request, call_next):
        # ES modules are cached hard by browsers; an old rules.js next to a new app.js breaks the page.
        response = await call_next(request)
        if request.url.path.startswith(("/body/", "/scan/", "/history/", "/app/")):
            response.headers.setdefault("Cache-Control", "no-cache")
        return response

    @app.get("/debug", include_in_schema=False)
    def debug_page():
        return FileResponse(Path(__file__).parent / "static/debug.html")

    @app.get("/", include_in_schema=False)
    def root_redirect():
        return RedirectResponse("/app/")

    @app.get("/scan", include_in_schema=False)
    def scan_redirect():
        return RedirectResponse("/scan/")

    @app.get("/app", include_in_schema=False)
    def app_redirect():
        return RedirectResponse("/app/")

    app.mount("/app", StaticFiles(directory=Path(__file__).parent / "static/app", html=True), name="app")
    app.mount("/scan", StaticFiles(directory=Path(__file__).parent / "static/scan", html=True), name="scan")

    @app.get("/body", include_in_schema=False)
    def body_redirect():
        return RedirectResponse("/body/")

    app.mount("/body", StaticFiles(directory=Path(__file__).parent / "static/body", html=True), name="body")

    @app.get("/history", include_in_schema=False)
    def history_redirect():
        return RedirectResponse("/history/")

    @app.get("/debug/sample", include_in_schema=False)
    def public_sample():
        path = Path(__file__).resolve().parents[1] / "artifacts/public-samples/000000000785.jpg"
        if not path.is_file():
            raise HTTPException(status_code=404, detail="Run python -m scripts.setup_samples first")
        return FileResponse(path, media_type="image/jpeg")

    @app.get("/schema")
    def schema():
        return SpinalStatus.model_json_schema()

    @app.get("/health")
    def health():
        return {"ok": True, "model": pipeline.model_info.model_dump(),
                "providers": getattr(pipeline.estimator, "providers", []), "thresholds_calibrated": False}

    @app.post("/summary", response_model=SpinalStatus)
    async def summary(request: Request):
        body = bytearray()
        async for chunk in request.stream():
            if len(body) + len(chunk) > 8 * 1024 * 1024:
                raise HTTPException(status_code=413, detail="scan body too large")
            body.extend(chunk)
        try:
            frames = TypeAdapter(Annotated[list[SpinalStatus], Field(min_length=1, max_length=3600)]).validate_json(body)
            return await run_in_threadpool(summarize, frames, pipeline.thresholds)
        except ValueError:
            raise HTTPException(status_code=422, detail="invalid scan: use compatible measurement frames with usable metrics")

    # ---------- Hi3D MCP (the service is the MCP client; tokens never reach the browser) ----------
    def hi3d_failure(exc: Hi3DError) -> HTTPException:
        return HTTPException(status_code=409 if isinstance(exc, Hi3DNotConnected) else 502, detail=str(exc))

    def require_ui_origin(request: Request, what: str = "Hi3D actions"):
        # Hi3D tool calls spend credits and coach calls spend Claude tokens: only this machine's UI may trigger them.
        if not origin_ok(request.headers.get("origin")):
            raise HTTPException(status_code=403, detail=f"{what} are only allowed from the local UI")

    # ---------- Claude coach (flags and answers only: the request models forbid images and landmarks) ----------
    @app.post("/coach/scan-explanation", response_model=ScanExplanation)
    def scan_explanation(finding: ScanFinding, request: Request):
        require_ui_origin(request, "Scan explanations")
        return explain_finding(finding, pipeline.thresholds, coach)

    @app.get("/coach/status")
    def coach_status():
        return coach.status()

    def coach_memory(profile_id: int | None, query: str) -> list[str]:
        # Saved report text only (no images); sent to Claude only when a profile is chosen and a key is set.
        if history is None or profile_id is None or history.store.get_profile(profile_id) is None:
            return []
        return history.context(profile_id, query, k=3)

    @app.post("/coach", response_model=CoachResponse)
    def coach_advise(req: CoachRequest, request: Request):
        require_ui_origin(request, "Coach requests")
        return coach.advise(req, coach_memory(req.profile_id, " ".join(f.title for f in req.flags) or req.mode))

    @app.post("/coach/ask", response_model=AskResponse)
    def coach_ask(req: AskRequest, request: Request):
        require_ui_origin(request, "Coach requests")
        answer = coach.ask(req, coach_memory(req.profile_id, req.question))
        if history is not None and req.session_id is not None and req.profile_id is not None:
            owner = history.store.session_owners([req.session_id]).get(req.session_id)
            if owner == req.profile_id:
                history.add_coach_answer(req.session_id, req.question, answer.answer)
        return answer

    # ---------- profiles and history (SQLite + FAISS; local health data) ----------
    def need_history() -> History:
        if history is None:
            raise HTTPException(status_code=503, detail="History storage is off in this service")
        return history

    def need_profile(profile_id: int) -> dict:
        profile = need_history().store.get_profile(profile_id)
        if profile is None:
            raise HTTPException(status_code=404, detail="No such profile")
        return profile

    def need_session(session_id: int) -> dict:
        try:
            return need_history().store.get_session(session_id)
        except KeyError:
            raise HTTPException(status_code=404, detail="No such session")

    @app.get("/history/status")
    def history_status():
        return {"enabled": history is not None, **(history.status() if history else {})}

    @app.get("/profiles")
    def profiles_list():
        return need_history().store.list_profiles()

    @app.post("/profiles", status_code=201)
    def profiles_create(body: ProfileIn, request: Request):
        require_ui_origin(request, "History changes")
        try:
            return need_history().create_profile(body.model_dump())
        except ValueError as exc:
            raise HTTPException(status_code=409, detail=str(exc))

    @app.get("/profiles/{profile_id}")
    def profiles_get(profile_id: int):
        return need_profile(profile_id)

    @app.delete("/profiles/{profile_id}")
    def profiles_delete(profile_id: int, request: Request):
        require_ui_origin(request, "History changes")
        need_profile(profile_id)
        gone = need_history().delete_profile(profile_id)
        return {"deleted_sessions": len(gone["sessions"]), "deleted_reports": len(gone["reports"])}

    @app.get("/profiles/{profile_id}/sessions")
    def profiles_sessions(profile_id: int):
        need_profile(profile_id)
        return need_history().store.list_sessions(profile_id)

    @app.post("/sessions/spine", status_code=201)
    def sessions_spine(body: SpineSessionIn, request: Request):
        require_ui_origin(request, "History changes")
        if body.summary.step != "summary":
            raise HTTPException(status_code=422, detail="save the scan summary, not a single frame")
        need_profile(body.profile_id)
        return need_history().save_spine(body.profile_id, body.summary)

    @app.post("/sessions/body", status_code=201)
    def sessions_body(body: BodySessionIn, request: Request):
        require_ui_origin(request, "History changes")
        need_profile(body.profile_id)
        data = body.model_dump(mode="json", exclude={"profile_id"}, exclude_none=True)
        return need_history().save_body(body.profile_id, data)

    @app.get("/sessions/{session_id}")
    def sessions_get(session_id: int):
        return need_session(session_id)

    @app.get("/sessions/{session_id}/similar")
    def sessions_similar(session_id: int, k: Annotated[int, Query(ge=1, le=20)] = 5,
                         scope: Literal["mine", "all"] = "mine"):
        need_session(session_id)
        return need_history().similar(session_id, k, scope)

    # ---------- each saved scan's own 3D spine (Hi3D; costs points only after the person approves) ----------
    def need_personal() -> PersonalSpine:
        if personal is None:
            raise HTTPException(status_code=503, detail="Own 3D spines are off in this service")
        return personal

    def personal_failure(exc: Exception) -> HTTPException:
        if isinstance(exc, (PersonalSpineError, Hi3DNotConnected)):
            return HTTPException(status_code=409, detail=str(exc))
        return HTTPException(status_code=502, detail=str(exc))

    @app.get("/sessions/{session_id}/personal-spine")
    def personal_status(session_id: int):
        need_session(session_id)
        row = need_personal().get(session_id) or {"status": "none"}
        return {**row, "hi3d_connected": hi3d.status()["connected"]}

    @app.post("/sessions/{session_id}/personal-spine/quote")
    def personal_quote(session_id: int, body: PersonalQuoteIn, request: Request):
        require_ui_origin(request, "Hi3D actions")
        try:
            images = [base64.b64decode(b, validate=True) for b in body.images]
        except (binascii.Error, ValueError):
            raise HTTPException(status_code=422, detail="pictures must be base64 PNG")
        try:
            out = need_personal().quote(session_id, images)
        except (PersonalSpineError, Hi3DError) as exc:
            raise personal_failure(exc)
        return {**out, "quote_id": personal.get(session_id)["quote_id"]}

    @app.post("/sessions/{session_id}/personal-spine/approve")
    def personal_approve(session_id: int, body: PersonalApproveIn, request: Request):
        require_ui_origin(request, "Hi3D actions")
        try:
            out = need_personal().approve(session_id, body.quote_id)
        except (PersonalSpineError, Hi3DError) as exc:
            raise personal_failure(exc)
        personal.watch(session_id)
        return out

    @app.get("/sessions/{session_id}/personal-spine.glb", include_in_schema=False)
    def personal_file(session_id: int):
        row = need_personal().get(session_id)
        path = personal.file_path(session_id)
        if not row or row["status"] != "ready" or not path.exists():
            raise HTTPException(status_code=404, detail="This scan has no own 3D spine yet")
        return FileResponse(path, media_type="model/gltf-binary")

    @app.get("/search")
    def search(q: Annotated[str, Query(min_length=1, max_length=300)], profile_id: int | None = None,
               k: Annotated[int, Query(ge=1, le=20)] = 5):
        if profile_id is not None:
            need_profile(profile_id)
        try:
            return need_history().search(q, profile_id, k)
        except SearchOff as exc:
            raise HTTPException(status_code=503, detail=str(exc))

    @app.get("/hi3d/status")
    def hi3d_status():
        return hi3d.status()

    @app.get("/hi3d/connect", include_in_schema=False)
    def hi3d_connect(request: Request, next: str | None = None):
        try:
            response = RedirectResponse(hi3d.start_auth(str(request.url_for("hi3d_callback"))))
        except Hi3DError as exc:
            raise hi3d_failure(exc)
        # Where the login comes back to: one of CueLab's own pages only, never another site.
        if next and HI3D_RETURN_RE.fullmatch(next):
            response.set_cookie(HI3D_RETURN_COOKIE, next, max_age=900, path="/hi3d", httponly=True, samesite="lax")
        else:
            response.delete_cookie(HI3D_RETURN_COOKIE, path="/hi3d")
        return response

    @app.get("/hi3d/callback", include_in_schema=False)
    def hi3d_callback(request: Request, code: str | None = None, state: str | None = None, error: str | None = None):
        back = request.cookies.get(HI3D_RETURN_COOKIE, "")
        page = back if HI3D_RETURN_RE.fullmatch(back) else "/scan/"

        def done(result: str) -> RedirectResponse:
            response = RedirectResponse(f"{page}?hi3d={result}")
            response.delete_cookie(HI3D_RETURN_COOKIE, path="/hi3d")
            return response

        if error or not code or not state:
            return done("error")
        try:
            hi3d.finish_auth(code, state)
        except Hi3DError:
            log.warning("Hi3D login could not be completed")
            return done("error")
        return done("connected")

    @app.post("/hi3d/disconnect")
    def hi3d_disconnect(request: Request):
        require_ui_origin(request)
        hi3d.disconnect()
        return hi3d.status()

    @app.get("/hi3d/tools")
    def hi3d_tools():
        try:
            return {"tools": hi3d.list_tools()}
        except Hi3DError as exc:
            raise hi3d_failure(exc)

    @app.post("/hi3d/call")
    def hi3d_call(call: ToolCall, request: Request):
        require_ui_origin(request)
        try:
            return hi3d.call_tool(call.name, call.arguments)
        except Hi3DError as exc:
            raise hi3d_failure(exc)

    @app.websocket("/ws/infer")
    async def infer(ws: WebSocket):
        origin = ws.headers.get("origin")
        if origin is not None and not origin_ok(origin):
            await ws.close(code=1008)
            return
        await ws.accept()
        connection = pipeline.fork()
        try:
            while True:
                message = await ws.receive()
                if message["type"] == "websocket.disconnect":
                    return
                text = message.get("text")
                if text is None or len(text.encode("utf-8")) > MAX_MESSAGE_BYTES:
                    await ws.send_json({"error": "expected a bounded JSON text frame"})
                    continue
                try:
                    frame = FrameIn.model_validate_json(text)
                    image = await run_in_threadpool(decode_jpeg, frame.image_b64)
                except (ValidationError, ValueError):
                    await ws.send_json({"error": "invalid frame: check session, step, timestamp and JPEG"})
                    continue
                try:
                    status = await run_in_threadpool(connection.process, image, frame.session_id, frame.step,
                                                     frame.timestamp_ms, frame.trunk_rotation_deg)
                except Exception:
                    connection.smoother.reset(frame.session_id)
                    log.exception("Inference failed")
                    await ws.send_json({"error": "inference failed; retry the frame"})
                    continue
                await ws.send_text(status.model_dump_json())
        except WebSocketDisconnect:
            return

    # Mounted last so /history/status (above) is not shadowed by the page.
    app.mount("/history", StaticFiles(directory=Path(__file__).parent / "static/history", html=True), name="history")
    return app


def main():
    import uvicorn
    from spine_service.estimator import SpinePoseRunner
    from spine_service.status import DEFAULT_THRESHOLDS, load_thresholds
    parser = argparse.ArgumentParser(description="Run the offline CueLab inference service")
    parser.add_argument("--device", choices=["cuda", "cpu"], default="cuda")
    parser.add_argument("--port", type=int, default=8001)
    parser.add_argument("--data-dir", type=Path, default=DEFAULT_DATA_DIR,
                        help="where profiles, sessions and search indexes are kept (default: ./data)")
    parser.add_argument("--open", default="/app/", metavar="PATH",
                        help="page to open in the browser once the server is up (default /app/)")
    parser.add_argument("--no-open", action="store_true", help="don't open a browser")
    parser.add_argument("--tunnel", action="store_true",
                        help="also trust https://*.trycloudflare.com pages (phone testing through cloudflared)")
    args = parser.parse_args()
    pipeline = Pipeline(SpinePoseRunner(args.device), load_thresholds(DEFAULT_THRESHOLDS))
    history = History.open(args.data_dir, load_embedder())
    hi3d = Hi3DClient()
    personal = PersonalSpine(history.store, hi3d, history.personal_dir)
    personal.resume()  # keep waiting on Hi3D jobs that were still running when the service stopped
    if not args.no_open:
        import threading
        import webbrowser
        url = f"http://localhost:{args.port}/{args.open.lstrip('/')}"
        threading.Timer(1.5, webbrowser.open, args=(url,)).start()
        print(f"Opening {url}")
    if args.tunnel:
        print("Trusting *.trycloudflare.com pages: anyone with the tunnel link can use the coach.")
    uvicorn.run(create_app(pipeline, hi3d=hi3d, history=history, personal=personal, allow_tunnel=args.tunnel),
                host="127.0.0.1", port=args.port, ws_max_size=MAX_MESSAGE_BYTES, ws_max_queue=2)


if __name__ == "__main__":
    main()
