"""Exercise a running real-model server at 15 requests/s using public photo replay."""
import argparse
import base64
import json
from pathlib import Path
import time

import cv2
import httpx
import numpy as np
from websockets.sync.client import connect

from spine_service.contract import MEASURE_STEPS, SpinalStatus


def encode(image):
    ok, data = cv2.imencode(".jpg", image)
    if not ok: raise ValueError("JPEG encoding failed")
    return base64.b64encode(data).decode()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("image", type=Path)
    parser.add_argument("--url", default="http://127.0.0.1:8001")
    parser.add_argument("--frames-per-step", type=int, default=30)
    args = parser.parse_args()
    if args.frames_per_step < 1: parser.error("frames-per-step must be positive")
    image = cv2.imread(str(args.image))
    if image is None: parser.error("unreadable image")
    rng = np.random.default_rng(42)
    variants = [image, cv2.flip(image, 1), cv2.convertScaleAbs(image, alpha=.6),
                cv2.GaussianBlur(image, (9, 9), 0)]
    encoded = [encode(item) for item in variants]
    blank = encode(np.zeros_like(image))
    artifact = Path("artifacts")
    artifact.mkdir(exist_ok=True)
    times, summaries, received, good, errors_checked = [], [], 0, 0, 0
    with httpx.Client(base_url=args.url, timeout=30, trust_env=False) as http:
        health = http.get("/health").raise_for_status().json()
        for run in range(2):
            session, frames = f"public-replay-{run}", []
            uri = args.url.replace("http://", "ws://").replace("https://", "wss://") + "/ws/infer"
            with connect(uri, open_timeout=10, max_size=4 * 1024 * 1024) as ws:
                # Invalid text, base64, output-only step and binary must all recover.
                for payload in ["{", json.dumps({"session_id": session, "step": "summary", "timestamp_ms": 0, "image_b64": encoded[0]}),
                                json.dumps({"session_id": session, "step": "side_stance", "timestamp_ms": 0, "image_b64": "!!!"}), b"binary"]:
                    ws.send(payload)
                    assert "error" in json.loads(ws.recv(timeout=10))
                    errors_checked += 1
                with (artifact / f"public-replay-{run}.jsonl").open("w", encoding="utf-8") as out:
                    for step in MEASURE_STEPS:
                        for index in range(args.frames_per_step):
                            start = time.perf_counter()
                            stamp = time.time_ns() // 1_000_000
                            lost = index in {10, 11}
                            payload = {"session_id": session, "step": step, "timestamp_ms": stamp,
                                       "image_b64": blank if lost else encoded[int(rng.integers(len(encoded)))]}
                            ws.send(json.dumps(payload))
                            reply = SpinalStatus.model_validate_json(ws.recv(timeout=10))
                            assert reply.session_id == session and reply.timestamp_ms == stamp and reply.step == step
                            if lost:
                                assert not reply.quality.ok and not reply.bones
                                assert all(r.status == "unknown" for r in reply.regions)
                            times.append(1000 * (time.perf_counter() - start))
                            received += 1
                            good += reply.quality.ok
                            frames.append(reply.model_dump(mode="json"))
                            out.write(reply.model_dump_json() + "\n")
                            time.sleep(max(0, 1 / 15 - (time.perf_counter() - start)))
                summary = http.post("/summary", json=frames).raise_for_status().json()
                assert summary["step"] == "summary" and summary["session_id"] == session
                summaries.append(summary)
            print(f"Completed public-image replay {run + 1}: {len(frames)} frames, reconnect verified", flush=True)
        mixed = [frames[0], {**frames[-1], "session_id": "wrong-session"}]
        assert http.post("/summary", json=mixed).status_code == 422
    p50, p95 = np.percentile(times, [50, 95]).tolist()
    report = {"source": "public MMPose/COCO still-image variants, NOT human scan accuracy evidence",
              "runs": 2, "frames": received, "quality_ok": good, "malformed_messages_recovered": errors_checked,
              "target_rate_fps": 15, "p50_roundtrip_ms": round(p50, 3), "p95_roundtrip_ms": round(p95, 3),
              "pass": p95 < 1000 / 15 and good > 0, "health": health}
    (artifact / "simulation-report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    (artifact / "simulation-summaries.json").write_text(json.dumps(summaries, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))
    if not report["pass"]: parser.exit(1, "Roundtrip latency acceptance failed\n")


if __name__ == "__main__":
    main()
