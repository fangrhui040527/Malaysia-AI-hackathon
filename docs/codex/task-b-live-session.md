# Codex task B: live session engine

You are building one piece of **CueLab**, a webcam posture and sports-movement checker made for a hackathon. **Hard deadline: merge by 6 Dec 2026, 06:00 MYT.** Read this whole file before you start. Also read `AGENTS.md`, `docs/plans/2026-12-05-fullbody-mvp.md` (the overall plan) and `spine_service/static/body/contract.js` (the shared contract: `METRICS`, `DRILLS`, `MODES`, `Frame`, `Rep`; you must not edit it).

## What you are building

The browser-side engine that turns MediaPipe Pose frames into joint angles. It cuts the movement into repetitions, scores left/right symmetry, detects fatigue (form breaking down across reps), guides the user into the right camera view, and records the worst rep for a slow-motion replay. **Everything runs on the device. Video frames stay in memory, are never uploaded or written to disk, and are dropped when the session ends.**

You don't decide what is "bad". Rule tables (Claude's `rules.js`) do that. Your engine calls an `evaluate(rep, event)` callback supplied by the app and passes the returned cues to the UI. Use the stub evaluator described below for testing.

The existing spine scan (`spine_service/static/scan/`) is your reference for camera, MediaPipe loading, speech and the loop:
- `scan/app.js` `loadTracker()` (lines ~53–64): MediaPipe Tasks Vision `PoseLandmarker`, local vendor bundle with CDN fallback, GPU then CPU, `runningMode: "VIDEO"`.
- `scan/app.js` `loop()`: timer-driven loop and `detectForVideo`. For the full body you also need `result.worldLandmarks[0]` (metres, hip-centred).
- `scan/protocol.js` `analyzePose()`: front, side and back view detection, distance, visibility. **Import and reuse it**; don't copy it. Landmarks are RAW (unmirrored); the display is mirrored with CSS.
- `scan/app.js` `say()`, `beep()`: speech and beep.

Do not modify anything in `scan/`.

## Deliverables

### B1. `spine_service/static/body/angles.js` (pure)
```js
export function computeMetrics(lm, world, aspect) → { [metric]: number }   // keys and sign conventions EXACTLY as contract METRICS
export function correctedLandmarks(lm, targets) → lm2   // 2D good-form outline, e.g. { knee_valgus_R: 0, trunk_ext: 5 }
```
- MediaPipe indices: shoulders 11/12, elbows 13/14, wrists 15/16, hips 23/24, knees 25/26, ankles 27/28, heels 29/30, foot index 31/32, ears 7/8, nose 0. Odd = the person's LEFT.
- `knee_valgus_*`: frontal-plane projection angle from the 2D image (hip → knee → ankle). Report 0 for a straight line, **+ when the knee is medial (toward the body midline)**. Medial direction depends on L/R, and the image is unmirrored: get the sign right and test it.
- Use world landmarks for flexion angles (`knee_flex`, `hip_flex`, `elbow_flex`, `shoulder_elev`). Use image landmarks for frontal and sagittal plane line angles (`trunk_ext`, `trunk_lat`, `neck_fwd`, `cva`, `shoulder_tilt`, `pelvis_drop`), multiplying x by `aspect` as `analyzePose` does.
- Omit a metric (don't return NaN) when its landmarks have visibility < 0.5.
- `correctedLandmarks`: rotate the child segment about the joint in the image plane so the named metric equals the target. It's used to draw the good-form outline in the replay.

### B2. `spine_service/static/body/drills.js` + `session.js` (pure, no DOM)
```js
import { createSession } from "./session.js";
const s = createSession({ mode, drill, evaluate, onEvent, onRep, onStatus });
s.push(frame);              // contract Frame { t, lm, world }; returns quickly (< 2 ms per frame)
s.reps;                     // Rep[] (contract typedef)
s.symmetry();               // { [metricBase]: { L, R, diffPct, level: "ok"|"watch"|"check" } }  watch ≥ 15 %, check ≥ 25 %
s.fatigue();                // null | { metric, firstAvg, lastAvg, drift, repIndex, level }
s.status;                   // "setup" | "ready" | "active" | "rest" | "done"
s.end();                    // → { mode, drill, reps, symmetry, fatigue, durationMs }
```
Rep and event detection per drill (smooth each metric with a short moving average or One-Euro filter first):

| Drill | Rep logic | Events (store all metrics at each) |
|---|---|---|
| `lunge` | Lead leg = the knee that bends more. A rep starts when `knee_flex` > 45° and ends when it is back below 20°. `side` = lead leg. | `bottom` = max lead `knee_flex` |
| `jump_land` | Baseline hip height while standing. Airborne when hips rise > 0.08 leg length; a rep ends after landing and recovery. | `contact` = first frame the ankles are back near baseline; `deepest` = max `knee_flex` after contact. Also store `absorb_ms` = deepest.t − contact.t. |
| `serve` | Hitting arm = the wrist that goes above the head. A rep runs from wrist above the shoulder to wrist back below the hip. | `trophy` = max `trunk_ext` while the hitting wrist is above the shoulder; `contact` = max hitting-wrist height |
| `gait` | One rep = one foot strike (local max of ankle y in the image, alternating sides). Cadence comes from strike times. | `strike` (stores `overstride`, `cadence`, `knee_flex` of the striking leg, `trunk_ext`) |
| `overhead_reach` | Rep when both wrists rise above the head and come back down. | `top` = max mean `shoulder_elev` |
| `balance` | Rep = continuous one-leg stance (one ankle > 0.05 leg length above the other) of at least 3 s; `side` = standing leg. | `hold` (stores mean `sway`, duration) |
| `hold_side`, `hold_front` | Rep = 5 s still (reuse `Steadiness` from `scan/protocol.js` if useful). | `hold` (mean of each metric) |

- `peak` in each Rep = max of each metric over the rep (for signed metrics, the value with the largest magnitude).
- `quality`: required view (contract `DRILLS[drill].view`) seen for ≥ 80 % of the rep and mean visibility. `ok: false` reps are kept but flagged.
- `onEvent(eventName, partialRep)` fires the moment an event is confirmed, so a live cue can play at the bottom of a lunge rather than after it. The engine calls `evaluate(partialRep, eventName)` there and passes the returned `{ cue, level, bones }[]` to `onEvent`.
- **Symmetry**: for drills with `side`, compare the L and R means of each event metric across reps. For bilateral drills (`overhead_reach`, `hold_front`), compare `_L` and `_R` metric pairs frame by frame.
- **Fatigue**: once there are 6 or more reps, compare the mean of the first 3 reps with the last 3 for the drill's key metric (lunge: lead `knee_valgus` at bottom; jump_land: `knee_valgus` at deepest; serve: `trunk_ext` at trophy; gait: `overstride`; overhead_reach: `shoulder_elev` gap). Drift ≥ 30 % in the bad direction → `watch`; ≥ 50 % → `check`. The UI turns that into "Form is breaking down, take a break".

### B3. `spine_service/static/body/camera.js` + `voice.js`
```js
export function checkSetup(analysis, lm, drill) → { ok, issues: ["turn_side"|"face_camera"|"step_back"|"step_closer"|"feet_out"|"not_visible"], message }
export function mountGuide(el, { view }) → { update(result), destroy() }   // body outline overlay, green when ok
export async function countdown(say, n = 3)
// voice.js
export function say(text, { lang = "en-GB", rate = 0.95 } = {}); export function beep(); export function setMuted(bool);
```
- `analysis` comes from `analyzePose()` in `scan/protocol.js`. Feet are required when `DRILLS[drill].feet` is true: ankles and heels visible and inside the frame.
- Messages are short and spoken, for example "Turn side-on to the camera", "Step back so your feet are in view".
- `say` must not queue a backlog: cancel stale cues, and never repeat the same cue within 3 s.

### B4. `spine_service/static/body/replay.js`
```js
export function createRecorder({ fps = 15, seconds = 20, width = 480 }) → {
  add(t, videoEl, lm),          // grabs an ImageBitmap (downscaled) at most `fps` times per second; ring buffer
  clip(tStart, tEnd) → Clip,    // frames + landmarks for one rep
  clear() }                     // drops all bitmaps (call at session end)
export function worstRep(reps, scoreFn) → Rep
export function playReplay(canvas, clip, { speed = 0.25, freezeAt, freezeMs = 2500, ghost, highlight, mirror = true }) → { stop() }
```
- Draw the skeleton over each frame. `highlight` is a list of MediaPipe landmark indices to draw in the level colour, with a ring. `ghost(lm) → lm2` (use `correctedLandmarks`) draws a dashed good-form outline on the freeze frame. Loop until `stop()`.
- Memory cap: ≤ 20 s × 15 fps at 480 px wide. Call `close()` on bitmaps when they are evicted.

### B5. Test page `spine_service/static/body/live.html`
A standalone page, using the `scan/` stylesheet look. It needs:
- a mode and drill picker
- camera **or** `?video=<url>` input (for example `?video=/scan/local/test3.mp4`, a local clip that is git-ignored and never pushed)
- the setup guide with countdown
- live metric readouts, rep counter, symmetry meter, fatigue banner, cue banner and speech
- an "End" button that shows the worst-rep replay
- a **stub evaluator** built from query params, e.g. `?rule=knee_valgus_R>8` → cue "Knee in!" with level `check` and bones `["patella_R"]`

Show `session.end()` JSON in a `<details>` block.

## Tests (must pass)
- `tests/js/angles.test.mjs`: synthetic landmark sets with known geometry. The valgus sign is correct for both legs, unmirrored. Trunk extension sign, CVA, knee flexion from world points, omitted metrics on low visibility, and `correctedLandmarks` reaching its target within 1°.
- `tests/js/session.test.mjs`: a generator in `tests/js/fixtures/body/` builds frame sequences (10 lunges alternating legs with a known valgus, 8 jumps, 12 serves, 30 s of gait at 170 spm, 8 overhead reaches with a 20° right-side deficit, one balance hold per leg). Assert rep counts, sides, event values within ±2°, cadence within ±5 spm, symmetry level, and fatigue firing on a sequence where valgus grows from 5° to 15°.
- Existing suites stay green: `node --test tests/js/*.test.mjs` and `.venv/Scripts/python.exe -m pytest -q`.

## Rules
- Vanilla ES modules, no bundler, no framework. Match the style of `scan/protocol.js`: pure logic separated from DOM, with comments that explain *why*.
- Only touch the files listed under "Codex B" in plan §3 (file ownership). Never edit `contract.js`, `scan/*`, `app.js`, `rules.js` or `coach.py`. If you need a contract change (a new metric or event), write it in your handoff note and use a local constant until then.
- No frame, image or landmark data is sent over the network or stored (no `localStorage` for frames). No telemetry.
- Work on branch `codex/live-session`. Make small commits. End every commit message with a blank line and `Co-Authored-By: OpenAI Codex <noreply@openai.com>`.
- Run the server: `.venv/Scripts/python.exe -m spine_service.app --port 5173`, then open http://localhost:5173/body/live.html.

## Done when
1. `/body/live.html` runs every drill from the webcam and from `?video=`. Reps count correctly in a manual check, cues fire at the right moment with the stub rule, the symmetry and fatigue banners appear, and the worst-rep replay plays slowed down and freezes with the good-form outline.
2. All tests pass. The engine averages under 2 ms per frame (log it on the page).
3. The handoff note below is filled in.

## Handoff note (fill in)
- Status: B1–B5 implemented on `codex/live-session`. Geometry, all eight drill detectors, event callbacks, symmetry, fatigue, setup/voice, bounded replay, and `/body/live.html` are available. No changes to shared contract, routes, scan, rules, or coach. Validation: 71 JavaScript checks (including browser helpers, imported by session.test.mjs); fresh Python and final review results recorded below when complete.
- Metrics or events added (need a contract update): no renamed or new metric/event IDs. Please add optional `Frame.aspect` (video width/height); `createSession` also accepts `aspect`, default 4/3. `onEvent(eventName, partialRep, cues)` passes evaluated cues as a third argument. `correctedLandmarks(lm, targets, aspect = 1)` has a backward-compatible aspect argument. Replay additionally supports `keep(start,end)` for the worst candidate, `clip(...,{take:true})`, and `Clip.close()` for explicit bitmap ownership.
- Measured per-frame cost: actual MediaPipe/local `test2.mp4` browser run averaged 0.10 ms for the session engine (excludes MediaPipe, decoding, and rendering). Synthetic gait benchmark is also checked against <2 ms/frame. The real clip produced one valid 5.015-second side hold, an event cue, and a quarter-speed worst-rep replay. The shorter `test3.mp4` did not produce a usable continuous hold; this is retained as an unsuccessful real-input check, not counted as a pass.
- Known issues / thresholds that need tuning: no live webcam or real sports-repetition count validation yet. Synthetic sequences verify 10 lunges, 8 jumps, 12 serves, ~85 alternating strikes in 30 seconds at 170 spm, 8 reaches, both balance sides, and posture holds. Image-plane metrics are omitted for the wrong view and when landmarks are hidden; world angles remain model estimates. The CVA uses shoulder centre as a C7 proxy, as specified, and must not use clinical C7-based norms without validation. Ankle roll remains a low-confidence projection proxy. Thresholds for movement segmentation, stillness, visibility, and fatigue need real-person tuning; this module does not establish injury risk.
- Replay lifetime: a single 300-bitmap maximum (15 fps × 20 s, width ≤480 px) includes the pinned worst candidate. At End, unselected bitmaps are closed; only the displayed replay remains in memory until Close replay, a new session, or page exit. No video or landmarks are uploaded or persisted. This resolves the spec's tension between dropping frames at End and showing a replay after End.
- Reproduction: `node --test tests/js/*.test.mjs`. Local test URL: `/body/live.html?mode=posture&drill=hold_side&video=/scan/local/test2.mp4&rule=neck_fwd%3E8`. Keep video filenames and pixels local; the test page only accepts same-origin video URLs. Browser native voices are restricted to installed local voices; spoken audio itself has not been audibly verified.
- Review carryover for the service owner (outside Task B file ownership): old adapter invalid-output handling, repeat-comparison provenance/reference bands, simulator success assertions, and checkpoint integrity findings remain in the previous inference-service review. Main already includes its summary-view and nose-confidence fixes.
