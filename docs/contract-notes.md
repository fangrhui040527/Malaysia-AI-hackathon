# SpinalStatus v1.0 integration

Service: `python -m spine_service.app` on `127.0.0.1:8001`. Schema: `contract/spinal_status.schema.json` and `GET /schema`. `GET /health` exposes model identity, active execution providers and calibration state.

## Live loop

Send JSON text to `ws://127.0.0.1:8001/ws/infer`:

```json
{"session_id":"adult-run1","step":"side_stance","timestamp_ms":1796342400000,"image_b64":"<base64 JPEG bytes>"}
```

Wait for one response before sending the next frame. A response is either SpinalStatus or `{"error":"..."}`. Malformed text/binary messages and inference exceptions produce errors without killing the connection. Disconnect/reconnect resets smoothing history. Separate connections have separate smoothing state even if they accidentally reuse the same session ID. GPU work is serialized.

Steps: `front_stance`, `side_stance`, `back_stance`, `forward_bend`, `shoulder_abduction`, `walking`. `summary` is output-only. Session IDs must be nonblank and at most 128 characters; timestamps are nonnegative integer milliseconds. JPEG payload limit: 2 MiB; decoded image limit: 2,073,600 pixels; WebSocket JSON limit: 3 MiB. No data-URL prefix. Browser origins are explicitly allowed for localhost/127.0.0.1 on ports 3000, 5173 and 8001.

The upstream UI detects and crops **one person**, verifies pose orientation and framing, and applies gesture logic. This top-down model adapter does not detect people or check whether the selected step matches the photograph. Preserve aspect ratio; do not mirror without maintaining the rig convention.

## Regions and quality

Five regions: neck, upper_back, lower_back, pelvis, shoulders. Only measured regions carry metrics. Unmeasured regions have `angles: {}`, `status: "unknown"`, and zero confidence. Failed quality or invalid geometry produces all unknown regions and no bones. Retain the last pose in grey when quality fails; never display stale flags as current measurements.

The quality gate uses landmark scores. It is not a validated blur, pose orientation or accuracy detector. SimCC scores are clipped to [0,1] to fit the existing contract. Thresholds are provisional, centrally configured, and do not represent clinical reference intervals.

| Step | Metrics |
|---|---|
| side_stance | neck.forward_deg; upper_back.kyphosis_deg; lower_back.lordosis_deg; pelvis.tilt_deg |
| front_stance / back_stance | upper_back.lateral_deg; lower_back.lateral_deg; shoulders.height_diff_deg; pelvis.obliquity_deg |
| forward_bend / shoulder_abduction | shoulders.height_diff_deg |
| walking | shoulders.height_diff_deg; pelvis.obliquity_deg |

Names are preserved from the frozen contract. The curve fields are geometric bend proxies, not anatomical measurements. Walking is a level check; there is no gait analysis.

Side stance also fails quality when the nose score is low (`low_confidence:nose`): the facing direction comes from nose vs ear, and an occluded nose could flip the sign of every sagittal rotation. Users must keep their face in profile, looking straight ahead.

## Bones

Degrees `(x,y,z)`. Convert degrees to radians when applying in three.js. Root → L5 → L4 → … → L1 → T12 → … → T1 → C7 → … → C1 → skull. L5 is relative to world-up; higher bones carry local rotations relative to their parent below. Rotations telescope to the segment orientation.

- Side view: x, positive forward; sign follows nose/ear facing direction.
- Front view: z. Back view: z with sign flipped.
- `shoulder_girdle` and `pelvis` are separate roots, not parents of L5; their frontal z represents signed level.
- Side pelvis has x tilt. Side skull carries x rotation relative to the top spine orientation.
- Spine rotations are emitted only for front, side and back stances. Other steps emit only measured supporting groups.

Twenty-four displayed vertebrae are resampled from seven trunk landmarks (18,30,29,28,27,26,19). They are illustrative rig poses, not independently measured vertebrae. Confirm axis conventions with the actual UI rig before the demo.

## Summary

`POST /summary` accepts a JSON array of 1–3600 frames, up to 8 MiB, from one session and one model/version. Recursive summaries and mixed identities are rejected (422). Only usable, quality-passed measurements contribute; unknown regions are excluded. Each metric is aggregated by median then reclassified. Latest usable timestamp is retained.

Bone x medians come from side stance and z medians from front stance; y is zero. Missing axes remain zero. A partial scan is returned with `quality.issues: ["incomplete_scan"]`; do not present it as a complete protocol. The endpoint does not enforce three repeats per step because the existing request contract has no repeat identifier.

`/summary` also rejects (422) any frame carrying a metric its step cannot measure (see the step table above) or an angle outside 0–180°.

## Guided scan page

`GET /scan/` serves a working reference for the six-step protocol (`spine_service/static/scan/`). Manning can copy the flow into the production UI:

| Step | On-screen instruction | Client pose check (MediaPipe) |
|---|---|---|
| front_stance | Face the camera. Stand tall, feet apart, arms relaxed by your sides. | head and a knee in view, good distance (head-to-hip span), facing, still |
| side_stance | Turn sideways. One shoulder points at the camera; look straight ahead. | in view, distance, side-on, head facing forward (ear spread < 0.11 × torso), still |
| back_stance | Back to the camera. Stand tall. | in view, distance, back, still |
| forward_bend | Keep your back to the camera. Slowly bend forward, arms hanging. | in view, shoulders near hip level or torso foreshortened (shoulder width > 1.5 × torso), still |
| shoulder_abduction | Face the camera. Arms out to the side at shoulder height. | in view, facing, wrists wide at shoulder height, still |
| walking | Walk slowly toward the camera, then back. | person present; timed 6 s |

Timing: 2 s steady hold × 3 repeats per standing step, 1.5 s relax between, 6 s walk. A hold only completes once the spine model has returned ≥6 quality-passed frames for it. Frames are person crops (padded landmark box, 3:4, ≤512 px tall, unmirrored JPEG) sent at ~15 fps, one in flight. Space = capture anyway, S = skip step (offered after 10 s). Voice reads each instruction and repeats the current hint. Results use plain-language labels (Typical / Keep an eye on it / Worth a check-up / Not measured) and a screening disclaimer. Logic is in `protocol.js` (unit-tested with `node --test tests/js/protocol.test.mjs`); the page is in `app.js`.

Why the side step checks the head: the neck angle comes from nose vs ear. In two real clips, looking at the screen while side-on spread the ears to 0.14–0.20 of torso length and the model read neck forward lean 23–34°; looking straight ahead (spread 0.01–0.10) read 6–14°. The hold now waits for the head to face forward.

## Replay

`fixtures/synthetic/*.jsonl`: 100 frames per step, synthetic-keypoints model identity, five quality-loss frames per file. Play at 15 lines/s. These files are not measurements of people. Public-image model replay outputs are in `artifacts/public-replay-*.jsonl` with separate provenance. Never use either dataset as human calibration evidence.
