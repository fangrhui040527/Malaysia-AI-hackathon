# Execution ledger — plan: superpowers/plans/2026-12-04-spine-inference-service.md

User authorized development from the existing design and plan on 2026-12-04, with sequential implementation, debugging, and realistic testing.

## Workflow

Superpowers: using-superpowers → existing design review → executing-plans → test-driven-development per task → systematic-debugging on failures → verification-before-completion → final independent code review.
using-git-worktrees: no existing repository; initialize the plan's dedicated cuelab-spine directory on an implementation branch. No existing branch to protect.
writing-plans/brainstorming: existing supplied plan and design are the starting scope, not a new design exercise. Reconcile verified defects in this ledger.

## Pre-flight

- Tasks 1→4: keypoint order and actual estimator API must come from pinned package source, not guessed COCO indices.
- Tasks 2→9→10: live requests must exclude summary; summary must reject mixed sessions, incompatible models, and incomplete measurement data.
- Tasks 3→4→7: invalid geometry and nonfinite model output must become unknown, never plausible numeric measurements.
- Tasks 4→5→7: confidence must cover the points actually used by each metric; unmeasured regions remain unknown.
- Tasks 6→7→10: rotations are local; combine sagittal and frontal summary axes separately rather than dilute them with zeros from other views.
- Tasks 7→9: bound and isolate smoothing state; reset after tracking loss; serialize GPU access.
- Tasks 8→11→12: distinguish synthetic transport fixtures, public-image model checks, and teammate webcam calibration. Do not label one as another.

## Rulings

- Ruling: execute the inference-service plan; full frontend, Hi3D, gait model and fine-tuning remain separate team deliverables per its explicit scope. Cost: full demo acceptance requires those integrations.
- Ruling: use local runtime/cache paths; machine Python launcher is inaccessible and only Python 3.14 is installed. Download Python 3.11 as planned.
- Ruling: retain uncalibrated metadata until real repeated teammate scans exist. Synthetic/public-image tests cannot establish personal scan repeatability or screening validity.

## Tasks

- Task 0: in progress — workspace and Python setup.
- Task 2: complete � 12 contract tests pass after RED/GREEN, schema generated. Added finite-number, unique-region and frame-identity validation.
- Task 1: adapter tests pass (7). Ruling: use the pinned package RTMPose on the supplied person crop, matching design data flow; avoids redundant full-frame detection and startup downloads. Explicit local checkpoint and verified CUDA provider required. GPU smoke pending downloads.
- Task 3: complete � 17 geometry cases, 36 total tests pass. Coincident, nonfinite and degenerate geometry rejected; duplicate interior points supported.
- Task 4: complete � 55 tests pass. Verified 7-point neck-to-hip chain; step-specific confidence. Ruling: straight-line float32 fixture tolerance relaxed to 0.0001 degrees after observed 0.0000073-degree quantization, far below 0.01-degree output precision.
- Task 5: complete � 68 tests pass. Invalid measurements classify unknown, config validated at startup, side-view ears included in quality gate. Thresholds remain explicitly uncalibrated (user deferred webcam scans).
- Task 6: complete � 80 tests pass. Ruling: added skull and sagittal pelvis rotation required by design scope; omit unmeasured spine/pelvis on other steps. Cost: UI needs additive skull/pelvis mappings; rig remains illustrative, not anatomical reconstruction.
- Task 7: complete � 99 tests pass. Bounded session EMA, reset on tracking loss, invalid geometry/keypoints yield unknown, shared estimator serialized, connection forks isolate state.
- Task 1 GPU smoke: real checkpoint produced 37 keypoints with CUDAExecutionProvider active. Ruling: upstream SimCC peak scores observed up to 1.5083; clamp to [0,1] for the documented quality-score contract, never describe as calibrated probabilities. Regression RED/GREEN added. cuDNN emitted a first-run execution-plan diagnostic although inference returned; investigate performance.
- Task 8 software: 103 tests pass; six synthetic 100-frame streams validate, each includes 5 correctly unknown quality-loss frames. User selected public samples now and webcam later; no human recordings claimed. Calibration/repeatability tooling shares stream parsing and was implemented/tested alongside validator.
- Task 9: complete � 120 tests pass, including 17 transport cases. Windows sandbox blocks asyncio internal socketpair; transport suite verified outside sandbox. JPEG size/type limits, WebSocket origin checks, binary/malformed-message recovery and inference exception recovery covered.
- Task 10: complete � 131 tests pass. Summary rejects mixed sessions/models/recursive summaries, skips unknown regions, uses newest usable timestamp, bounds body/count and marks incomplete scans. View-specific bone axes retained.
- Task 0: complete � local Python, locked dependencies, isolated project branch, GPU runtime and checkpoint installed.
- Task 11: complete for inference and local transport � real GPU p95 8.686 ms (200 frames); real WS p95 44.071 ms at 15 FPS (360 frames). Production 3D renderer remains unavailable.
- Task 12: tooling complete; human calibration/repeatability explicitly deferred by user. Synthetic calibration-report smoke succeeded; thresholds were not changed.
- Task 13: local integration notes, README, skill routing, ADR supplement and testing evidence written. Browser six-step replay/summary/reconnect verified; production team UI joint test and external handoff remain pending. No messages sent.

## After Codex session limit (2026-12-04, Claude)

- Review fixes: Codex had implemented step-aware summary validation (`METRICS_BY_STEP`; wrong-view metrics and angles outside 0-180 deg rejected) and written a failing test for occluded-nose side poses, then hit its limit. Completed the GREEN step: side stance quality now requires the nose (`low_confidence:nose`). 139 tests pass. Commit 19d2bc8. Any further review findings not written to disk are unknown.
- Added guided `/scan` page (commits cc72fb0, ca9abec): six-step webcam protocol with MediaPipe pose checks, auto-advance on steady hold, voice cues, results cards; `scripts/setup_scan_assets.py` for offline MediaPipe; 8 JS protocol tests plus 2 Python page tests. Verified end to end in the in-app browser with an image source; real-person run pending.
- Docs updated: README, testing, contract notes and this ledger.
- Real-person clips (2026-12-04): two phone videos stepped through /scan logic by a local harness. Fixed: head-to-knees framing (3772ff8); one knee side-on and bends toward the camera (064f017); side step waits for head facing forward (turned head inflated neck to 23-34 deg). Full six-step run completes on clip 2. Open: back-view lower-back lateral reads higher than front view; calibration still needed.
- Hi3D + 3D spine (2026-12-04): service is an OAuth MCP client of Hi3D (`spine_service/hi3d.py`, `/hi3d/*` routes). Generated a reference spine with Hi3D (user approved 8, 45 and 20 points) and split it into 55 parts. three.js viewer on the results screen and `scan/spine.html`: region tint from the summary, optional pose from bone rotations. Split model `spine-parts.glb` committed; originals local only.
- Clearer 3D angles (2026-12-04): posed view shows reference outline, per-piece colour and real-angle labels, the neck lean against a vertical (exact at Real), ×2/×3 drawing and a neck close-up.
