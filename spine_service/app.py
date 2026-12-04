"""Local request/reply inference transport. One frame in flight per client."""
import argparse
import base64
import binascii
from io import BytesIO
import logging
from pathlib import Path
from typing import Annotated, Literal

import cv2
import numpy as np
from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel, Field, TypeAdapter, ValidationError

from spine_service.contract import SessionId, SpinalStatus
from spine_service.pipeline import Pipeline
from spine_service.summary import summarize

UI_ORIGINS = [f"http://{host}:{port}" for host in ("localhost", "127.0.0.1") for port in (5173, 3000, 8001)]
MAX_IMAGE_BYTES = 2 * 1024 * 1024
MAX_MESSAGE_BYTES = 3 * 1024 * 1024
MAX_IMAGE_PIXELS = 1920 * 1080
log = logging.getLogger(__name__)


class FrameIn(BaseModel):
    session_id: SessionId
    step: Literal["front_stance", "side_stance", "back_stance", "forward_bend", "shoulder_abduction", "walking"]
    timestamp_ms: int = Field(ge=0, strict=True)
    image_b64: str = Field(min_length=1, max_length=(MAX_IMAGE_BYTES + 2) // 3 * 4)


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


def create_app(pipeline: Pipeline) -> FastAPI:
    app = FastAPI(title="CueLab spine inference", version="1.0")
    app.add_middleware(CORSMiddleware, allow_origins=UI_ORIGINS, allow_methods=["GET", "POST"], allow_headers=["content-type"])

    @app.get("/debug", include_in_schema=False)
    def debug_page():
        return FileResponse(Path(__file__).parent / "static/debug.html")

    @app.get("/scan", include_in_schema=False)
    def scan_redirect():
        return RedirectResponse("/scan/")

    app.mount("/scan", StaticFiles(directory=Path(__file__).parent / "static/scan", html=True), name="scan")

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

    @app.websocket("/ws/infer")
    async def infer(ws: WebSocket):
        origin = ws.headers.get("origin")
        if origin is not None and origin not in UI_ORIGINS:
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
                    status = await run_in_threadpool(connection.process, image, frame.session_id, frame.step, frame.timestamp_ms)
                except Exception:
                    connection.smoother.reset(frame.session_id)
                    log.exception("Inference failed")
                    await ws.send_json({"error": "inference failed; retry the frame"})
                    continue
                await ws.send_text(status.model_dump_json())
        except WebSocketDisconnect:
            return

    return app


def main():
    import uvicorn
    from spine_service.estimator import SpinePoseRunner
    from spine_service.status import DEFAULT_THRESHOLDS, load_thresholds
    parser = argparse.ArgumentParser(description="Run the offline CueLab inference service")
    parser.add_argument("--device", choices=["cuda", "cpu"], default="cuda")
    parser.add_argument("--port", type=int, default=8001)
    args = parser.parse_args()
    pipeline = Pipeline(SpinePoseRunner(args.device), load_thresholds(DEFAULT_THRESHOLDS))
    uvicorn.run(create_app(pipeline), host="127.0.0.1", port=args.port, ws_max_size=MAX_MESSAGE_BYTES, ws_max_queue=2)


if __name__ == "__main__":
    main()
