# Testing evidence — 2026-12-04

Run by Codex on the local Windows laptop, NVIDIA RTX 4060 (8 GiB), driver 610.88, Python 3.11.17, SpinePose 2.1.0, ONNX Runtime GPU 1.32.0. Commands run from `cuelab-spine/`.

## Automated checks

| Check | Result | Evidence |
|---|---|---|
| Unit and transport suite | 139 passed after review fixes (132 at pre-review gate) | `.venv/Scripts/python.exe -m pytest -q` |
| Guided-scan protocol logic (pose checks, steadiness, crop, wording) | 8 passed on synthetic MediaPipe landmarks | `node --test tests/js/protocol.test.mjs` |
| Synthetic replay schema and quality invariant | 600/600 valid; 570 quality-passed and 30 deliberately unknown | `fixtures/synthetic/*.jsonl`, `scripts.validate_stream` |
| Real public-image replay | Two scans without server restart; 360 frames total; 336 quality-passed, 24 deliberately blank/unknown | `artifacts/public-replay-0.jsonl`, `public-replay-1.jsonl` |
| Malformed-frame recovery | 8/8 expected error replies, subsequent valid frames succeed | `artifacts/simulation-report.json` |
| Real GPU warm latency, 200 frames | p50 5.018 ms; p95 8.686 ms; 115.13 FPS at p95; 200 quality-passed | `artifacts/benchmark.json` |
| Real WebSocket roundtrip, paced at 15 FPS | p50 22.694 ms; p95 44.071 ms; target passed | `artifacts/simulation-report.json` |
| Public image robustness | 9 cases; black, white and random noise yield unknown; real person samples process | `artifacts/real-model-check.json` |
| CPU/CUDA parity | max coordinate difference 0 px; max bounded score difference 0.000105 | `artifacts/real-model-check.json` |

Latency measurements are observed on this laptop, not universal guarantees. The GPU benchmark includes inference, geometry, smoothing and serialization. WebSocket timing includes JPEG decoding and transport. Neither measures the production three.js renderer.

## Browser interaction

Used the actual local page at `/debug` through the in-app browser:

- Loaded public sample, connected to the GPU service, and sent a frame.
- Sent malformed JSON and recovered on the same connection.
- Simulated tracking loss: all five regions became unknown.
- Completed six steps / 90 frames, including six tracking-loss frames.
- Requested and observed a full summary.
- Disconnected and successfully reconnected by sending another frame.
- Inspected rendered layout and browser console: no error/warning entries.
- Download-event automation timed out and reset its tooling session. The on-page export payload logic exists, but saved-file delivery was not confirmed by that check.

Public replay sends the same photograph and transformations through protocol message types. It validates transport, serialization, state handling and real-model execution; it is **not** a six-pose human recording or a ground-truth accuracy test.

## Bugs and environmental issues investigated

- Actual SimCC scores reached 1.5083; added bounded conversion and regression coverage.
- Degenerate geometry and nonfinite keypoints could produce crashes or false values; now yield unknown measurements.
- Tracking loss previously retained old smoothing state; now resets before reacquisition.
- Summary accepted mixed identities and unknown measurements; now rejects/filters them and marks partial scans.
- Windows sandbox prevented asyncio socketpair creation; stack trace identified `socket.accept` before application code. Transport suite passed with approved loopback access.
- Initial checkpoint transfer stalled; resumed bounded transfer, validated ONNX and recorded SHA-256.
- ONNX Runtime/cuDNN logs a first-inference `No execution plans support the graph` diagnostic, then returns valid CUDA results. HEURISTIC search did not remove it. Warm performance and CPU/CUDA parity passed; diagnostic is retained rather than hidden. Treat a future actual inference error as a failed check.

## Guided scan page (`/scan`), 2026-12-04, Claude

Run in the in-app browser against a second service instance on port 5173 (same code, CUDA). The in-app browser has no camera, so `?source=/debug/sample` (public skier photo) replaced the webcam:

- Setup card reported pose tracker (MediaPipe 0.10.14, CDN) and GPU spine model ready.
- Live checklist and hints updated from MediaPipe landmarks; the 3/4-turned skier correctly failed "Facing the camera".
- With "capture anyway", all six steps ran: hold countdown, spine-model frames counted per hold, relax between three repeats, step transitions, timed walk, `/summary`, results cards and screening disclaimer.
- Bug found and fixed: the frame loop relied on `requestAnimationFrame`, which did not fire in a non-repainting window and froze holds. The loop is now a 33 ms timer.
- Not verified: a real person in front of a webcam, spoken cues (no audio output checked), the offline vendor path, and orientation/bend/arms thresholds on real people.

## Real-person video runs (`/scan` logic), 2026-12-04, Claude

Two phone clips of one adult (576×1024 portrait, laptop-height view; kept local in the gitignored `spine_service/static/scan/local/`). The in-app browser pane reported the page hidden, which paused the video and throttled timers, so a local harness (`local/harness.js`, not committed) stepped each clip frame by frame through the same `protocol.js` checks, hold/repeat rules, `/ws/infer` and `/summary`.

- Clip 1 (45 s, ~2 s per pose): exposed "head to feet" failing on every frame (feet on the frame edge). Fixed: head to knees, distance from head-to-hip span. Poses too short for a full scan.
- Clip 2 (82 s, ~10 s per pose): exposed the side step failing on the hidden far knee and a bend toward the camera never detected. Fixed: one knee is enough; torso foreshortening counts as a bend. Then all six steps completed, nothing skipped; 744/745 model frames passed quality.
- Neck forward lean read 25.6° ("check") because the head turned toward the camera while side-on (see contract notes). Fixed with a head-facing-forward check on the side step.
- Frames sent during the 1.2 s lost-pose grace of a hold (mid-turn, head turned) reached `/summary` (side neck p90 51.5°). Holds now send frames only while the pose checks pass. Clip 2 re-run: 615/615 frames quality-ok; side neck spread 7.4–11.5° (p10–p90), all regions typical.
- Still open: lower-back lateral reads higher from behind (median 7.5°) than from the front (1.9°) for the same standing person. Needs calibration with real people.
- Not verified: a live webcam session, spoken cues, other body types and camera heights.

## 3D spine viewer and Hi3D, 2026-12-04, Claude

- Hi3D MCP: service connected through OAuth (user signed in on Hi3D), listed tools, ran quote-then-create with the user's approval at each step (8 + 45 + 20 points): spine images, image-to-3D, split into parts. No person image was sent; prompts described a generic adult spine.
- Viewer in the in-app browser, `spine.html` and the `/scan/` results screen: `models/spine-parts.glb` loaded, all 55 parts rendered in one bone colour. With a display-only test summary (neck "check", lower back "watch") 22 parts were tinted, the caption changed, and **Pose from my scan** toggled. With the clip 2 summary nothing was tinted (all typical) and posing was visibly subtle (small angles).
- 12 Python tests cover the Hi3D client and routes against a fake MCP server; 4 JS tests cover region bands, levels and the rotation mapping.
- Not verified: rig axes against the measured angles on a real person, a full scan ending on the results viewer with the webcam, devices without WebGL.

## Clearer 3D angles, 2026-12-04, Claude

- Third clip (46 s): 5 of 6 steps (no arms-out pose in the clip), 594/594 frames quality-ok, neck 24.7° (watch), pelvis obliquity 3.2° (watch). A side frame shows the head looking ahead, so the neck reading is not the head-turn artefact.
- Posed viewer in the browser with clip 2 and clip 3: neck line measured 24.6° at Real, 49.3° at ×2 and 74.0° at ×3 for a 24.7° reading; 17.7° at ×2 for clip 2 (8.9°). Turning posing off restores the model (-13.4°). Labels for off-screen pieces hide in the neck close-up. Same controls on the `/scan/` results screen.
- 5 new JS tests (neck spread, scaling, label text, colour levels, label layout).

## Pending human/team acceptance

User explicitly chose public samples now and webcam testing later. Still required:

- A live webcam run of `/scan` (recorded-clip runs above are done) and pose-check tuning across more people.

- Six correctly posed adult webcam streams, at least 100 frames each.
- Repeated teammate scans and threshold review; current thresholds remain uncalibrated.
- Ground-truth held-out keypoint accuracy and any model comparison.
- Production MediaPipe/three.js integration, render FPS and rig-axis verification.
- Team demo rehearsal; rig-axis check of the 3D spine pose against real scans.

Use `scripts.record_stream`, `scripts.calibrate --compare`, and the integration notes for these checks. No synthetic/public-photo results are used to claim human repeatability.
