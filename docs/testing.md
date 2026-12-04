# Testing evidence — 2026-12-04

Run by Codex on the local Windows laptop, NVIDIA RTX 4060 (8 GiB), driver 610.88, Python 3.11.17, SpinePose 2.1.0, ONNX Runtime GPU 1.32.0. Commands run from `cuelab-spine/`.

## Automated checks

| Check | Result | Evidence |
|---|---|---|
| Unit and transport suite | 132 passed at pre-review gate | `.venv/Scripts/python.exe -m pytest -q` |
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

## Pending human/team acceptance

User explicitly chose public samples now and webcam testing later. Still required:

- Six correctly posed adult webcam streams, at least 100 frames each.
- Repeated teammate scans and threshold review; current thresholds remain uncalibrated.
- Ground-truth held-out keypoint accuracy and any model comparison.
- Production MediaPipe/three.js integration, render FPS and rig-axis verification.
- Hi3D snapshot integration and complete team demo rehearsal.

Use `scripts.record_stream`, `scripts.calibrate --compare`, and the integration notes for these checks. No synthetic/public-photo results are used to claim human repeatability.
