# Guided spine scan: uploaded-video implementation plan

Status: implementation and UI integration completed on feat/video-upload. Automatic action detection uses existing checks without user-marked timestamps. Real-recording acceptance remains pending.

Related feature: [Badminton lunge video upload](2026-12-06-badminton-video-upload.md). The badminton plan reuses its existing browser-only sports engine; it does not use this scan's seven-action protocol or `/ws/infer` pipeline.

## Goal

Offer two choices at the start of `/scan/`:

1. **Live webcam scan** — retain the existing guided scan and its behavior.
2. **Upload recorded video** — analyze one continuous recording automatically.

The upload contains seven actions in order: front stance, side stance, back stance, left bend, right bend, arms out at shoulder height, then walking. No individual photos or manual action-start markers are required. The upload option selects a previously recorded file; adding an in-page video recorder is outside this plan.

Accept MP4 and WebM. Recommend 60–90 seconds, enforce a maximum of 120 seconds, and carry forward the proposed 500 MB cap as 500,000,000 bytes. A clip shorter than 60 seconds is not rejected solely for its duration, but still needs sufficient usable evidence for every action.

The complete video stays in the browser and is never uploaded or stored by CueLab. Only sampled cropped frames go to the existing local `/ws/infer` service at approximately 15 fps maximum. No person frames go to an external provider. Preserve privacy, screening, saving-consent and Hi3D approval messaging.

## Checkout and ownership prerequisite

The feature branch `feat/video-upload` was fast-forwarded to `origin/main` at
`e390152` before implementation. The required seven-action protocol is present.
The user explicitly authorized this feature, including narrow scan/body UI,
processing, report, documentation and test integration. Shared contracts remain
read-only. The older six-action checkout discrepancy is resolved.

The full-body ownership plan in `docs/plans/2026-12-05-fullbody-mvp.md` does not assign scan edits to Codex A/B. Assign the feature as a separate scan task and coordinate ownership of the frontend and its tests. Keep changes out of unrelated `/body/` flows, shared contracts and Hi3D backend code. No data downloads without user approval, no new framework or bundler, and no committed personal clips or secrets.

## User flow

1. Choose **Upload recorded video**. No camera permission is requested.
2. Read the recording guide: seven actions in order, full required framing, good lighting, sufficient holds, and arms out at shoulder height. Select a profile for History/personal-spine features, retaining the existing report-saving consent rules.
3. Select one MP4 or WebM. Validate size, duration, video dimensions and decoding support. Show an actionable error for invalid files.
4. Preview the recording with playback/seek controls. No timestamps need to be marked.
5. Click **Analyze video**. Start at the beginning, automatically identify actions in the required order, and show the detected action, hold progress and overall processing progress. The user does not repeat the movements live. Provide pause/resume and reset.
6. If an action is missing, out of order, too short, ambiguous or fails quality checks, continue analyzing later detectable actions and keep the missing action(s) in browser memory. At the end, ask the user to upload a retake containing only those actions, in order, and only the remaining required holds. Do not guess a label or silently count an action as passed.
7. Merge retake measurements with the already measured actions in memory. Only when all seven actions pass, use the existing summary/results path and saved-report/follow-up behavior.
8. Where eligible, preserve the free personal Hi3D quote followed by explicit approval of the points cost or decline. Hi3D receives rendered spine-model views derived from the results, never video frames of the person.

## Detection approach

Reuse existing `analyzePose`, `evaluateStep`, `Steadiness`, `cropBox` and the seven-action `STEPS` definitions from the correct baseline. Existing pose checks recognize useful individual poses, but they are not a reliable action-transition detector on their own:

- Front stance can also pass while arms are raised.
- Back stance can also pass during a side bend.
- Walking currently checks only person presence, which cannot distinguish walking from standing still.

Add upload-only sequential transition logic rather than modifying webcam thresholds or behavior:

- Track the expected action, confirmed action, repeat progress and recent timestamped pose evidence. Advance only after the current action is complete and the next action has sustained qualifying evidence.
- Add upload-specific exclusions for overlapping poses: neutral front stance excludes raised arms; neutral back stance excludes side bends. Use the existing shoulder-height arms and bend-direction checks from the correct baseline.
- Detect sustained later actions with action-specific pose signals, independently of measurement gates such as distance, stillness, full-body framing and inference quality. If the clip visibly moves to a later action before completing the current one, record the missing action and continue; never count transition-only signals as measured evidence.
- Ignore turning/transition frames instead of treating them as measurements. Require sustained evidence and separate entry/exit thresholds to avoid changing actions on one noisy frame. The confirmation window should be tested and tuned on real clips; a roughly 600 ms candidate window is an initial proposal, not a validated accuracy claim.
- Retain a bounded window of candidate landmark/timestamp evidence so confirmation does not discard the start of a hold. Do not retain a full decoded-frame buffer. If the controller replays a candidate interval for inference, reset temporal tracker state and do not count samples twice.
- Preserve protocol hold duration, repeat count, rest and minimum quality-frame requirements. In the reviewed seven-action baseline these are two-second holds, six quality-passing replies per hold, 1.5-second rests, three repeats for front/side/back/arms and two repeats per bend.
- For walking, require the arms-out action to finish, arms to lower, and sustained movement evidence before starting the six-second measurement interval. Evaluate image-space approach/retreat and leg/ankle movement from visible landmarks. Camera motion, standing sway and arm lowering alone must not count as walking. If the needed evidence is obscured or ambiguous, fail clearly rather than substituting the existing presence-only check.
- Keep detection heuristics inside the upload module. Do not introduce a new model, external vision provider or shared-contract field.
- Require all seven actions to pass before saving an upload result. The server's `incomplete_scan` flag checks step coverage; it does not prove every frontend hold/repeat completed.

Automatic detection is the intended normal flow. Reliability must be established through real seven-action recordings, especially the arms-to-walking transition. If the simple heuristics fail acceptance, report that limitation and revisit the design; do not silently add mandatory manual markers or lower quality requirements.

## Likely files

| File | Responsibility |
|---|---|
| `spine_service/static/scan/index.html` | Two source choices, recording guide, file input, preview and upload controls |
| `spine_service/static/scan/styles.css` | Upload layout and correctly aligned clip/overlay display |
| `spine_service/static/scan/app.js` | Source routing, upload integration and reuse of existing inference/results functions |
| New `spine_service/static/scan/upload-video.js` | Validation, object URL ownership, media sampling and cleanup |
| New `spine_service/static/scan/upload-session.js` | Pure sequential action detection, timing, repeats and quality state |
| New `tests/js/scan-upload.test.mjs` | Media lifecycle, sampling, rate and transport tests using fakes |
| New `tests/js/scan-upload-session.test.mjs` | Automatic transitions, ambiguous sequences, timing and quality tests |
| `tests/test_scan_page.py` | New static assets and start-screen controls |

Reuse the seven-action `protocol.js` without changing its definitions. Reuse report, History, shared mobile and personal-spine interfaces. No upload route, backend schema change or server-side video processing is expected. Reconfirm all file/function references after resolving the baseline discrepancy above.

## Implementation sequence

### 1. File validation and preview

- Keep webcam selected by default and preserve its startup, prompts, flip, force/skip and retry behavior. Upload mode never requests camera permission.
- Validate file size first, then use filename/MIME hints plus actual browser metadata/decoding. The accept attribute is not validation.
- Reject empty, corrupt, unsupported-codec, audio-only or zero-dimension files. Require finite positive duration at most 120 seconds. Handle metadata/decode timeout and unknown duration without bypassing limits.
- Use `URL.createObjectURL(file)` and muted, non-looping playback. Preview does not send inference requests or create reports.
- Keep video bytes, object URLs and filenames out of saved report payloads, local/session storage, logs and external requests.
- Test size/duration boundaries and decode failures, including files with missing MIME metadata.

### 2. Sampling and automatic analysis

- Implement the upload controller separately from the webcam state machine. Supply decoded media timestamps, pose evidence and correlated inference replies; expose progress/completion/failure without DOM dependencies.
- Sample at approximately 15 distinct frames per second of clip time, with actual inference sends capped at 15 per wall-clock second and only one outstanding request. Use bounded seek/sample processing so a slow service does not consume or miss later actions. Processing may take longer than the clip duration.
- Derive steadiness, transition confirmation, holds, rests and walking duration from sampled media time. Pauses, decoder stalls, duplicate frames, network waits and skipped time gaps do not count as pose evidence.
- Keep MediaPipe timestamps monotonic; reset/recreate temporal tracking after rewind/retry or candidate-interval replay.
- Reuse the unmirrored person crop, maximum 512-pixel crop height and current JPEG quality. Send the existing `{session_id, step, timestamp_ms, image_b64}` shape to the same-origin local `/ws/infer`.
- Correlate replies with run, socket, action, repeat and request timestamp. An old response must neither enter a new run nor clear its newer pending request.
- Stage measurements for confirmed actions/repeats. Discard transition/failed-attempt measurements and avoid duplicates on replay. Do not mislabel later frames when an expected action is missing.
- Test all valid transitions, pose overlap, order errors, missing actions, noise, paused playback, slow inference and stale replies.

### 3. Controls, errors and cleanup

- Use explicit validating, preview, analyzing, paused, incomplete/error, summarizing and results states.
- Pause stops sample scheduling; one pending reply may settle once. Resume at the next unprocessed sample. Disable arbitrary seek during analysis; returning to preview invalidates the current attempt.
- Disable live force/skip buttons and shortcuts in upload mode. Explain recorded-frame failures rather than asking the user to move in front of a webcam.
- At EOF, drain the pending reply before checking completion. Never loop, repeat the last frame or claim an incomplete scan succeeded.
- Retry starts the same clip from the beginning with a fresh session, tracker, socket context and counters. Reset/replacement releases the old file.
- Stop advancement on inference timeout/disconnect, with bounded recovery/error handling. Stale reconnect timers must not revive abandoned runs.
- Cancel timers/listeners/seeks/reconnects, invalidate asynchronous callbacks, close upload-owned tracker/socket resources, detach media, revoke object URLs and release file/canvas references on replacement, reset, completion and page exit.
- Test repeated clicks, replacement during loading, errors and late callbacks.

### 4. Existing reports and Hi3D

- On complete analysis, invoke `finish()` → `/summary` → `showResults()` once on the correct baseline.
- Preserve consent-aware report saving, profile-based History, `historyId`, conditions, explanations, standard spine, similar scans, native-app bridge, data export and existing follow-up options.
- Guard asynchronous save/completion work so canceled runs cannot overwrite newer runs or save duplicates.
- Preserve personal-spine eligibility, free quote, points display, explicit approval, decline, progress polling and model switch. Do not use uploaded person frames in place of `spine3d.js` viewer snapshots.
- Verify the summary against the existing 8 MiB body / 3,600-frame limits on the correct baseline. Around 1,800 samples fit the count limit for a two-minute clip, but serialized byte size still needs checking.
- Exercise Hi3D with mocks; a real paid generation requires explicit approval.

## Verification

Focused automated coverage:

- MP4/WebM acceptance, missing MIME, unsupported codecs, corrupt/empty/audio-only files and metadata timeout.
- Exactly 120 seconds / 500,000,000 bytes accepted; values above rejected; shorter clips checked for evidence rather than an arbitrary 60-second minimum.
- Seven correctly ordered actions detected without markers; front-with-arms and back-with-bend overlap cannot prematurely complete neutral stances.
- Single-frame noise and turning frames cannot advance steps; missing/out-of-order actions do not silently succeed.
- Arms lowering alone, standing sway, camera motion and a stationary person cannot count as walking. Verify real approach/retreat and reject insufficient landmark visibility.
- Existing hold/repeat/quality thresholds, pause/resume, duplicate timestamps, gaps, slow replies, errors and reset isolation.
- EOF at every stage, final pending reply, exactly-once summary/save, bounded resources and object URL cleanup.
- No upload camera permission, whole-file transmission or persistence; same report and Hi3D payload interfaces; webcam regressions.

Commands during implementation, after reconciling the baseline and confirming the test files exist:

```powershell
node --test tests/js/scan-upload.test.mjs tests/js/scan-upload-session.test.mjs tests/js/protocol.test.mjs tests/js/reports.test.mjs
.venv/Scripts/python.exe -m pytest -q tests/test_scan_page.py tests/test_app.py tests/test_summary.py tests/test_history_api.py tests/test_personal.py tests/test_personal_api.py tests/test_hi3d.py
node --test tests/js/*.test.mjs
.venv/Scripts/python.exe -m pytest -q
.venv/Scripts/python.exe -m spine_service.app --port 5173
```

Manual acceptance:

1. Analyze real continuous seven-action MP4 and WebM clips without setting timestamps. Include varying action lengths, portrait/landscape recordings, transitions and negative examples. Keep personal clips local and git-ignored; ask before downloading data.
2. Compare detected intervals with human-annotated action intervals for verification only. Every passing clip must use correctly labeled measurements; known missing/ambiguous actions must fail visibly. Establish an agreed real-clip test set and acceptance target before calling detection reliable.
3. Exercise preview, start, pause/resume, retry/reset, replacement, early EOF, poor pose/quality, service interruption and page exit.
4. Complete a live webcam regression with its existing controls and report behavior.
5. Verify saved reports and follow-ups with/without the existing consent and profile prerequisites. Reopen a saved report and test Hi3D quote/decline/approval/completion using mocks.
6. Inspect network/storage to confirm only bounded crops reach local inference and only derived reports are persisted. Static model/CDN downloads must not be confused with transmission of user video.

Older six-action or synthetic/public-image checks are not evidence of correct seven-action automatic segmentation.

## Remaining risks and decisions

- Resolve the older current checkout versus the required seven-action baseline before implementation; preserve shared contracts.
- Confirm the proposed 500 MB cap; the two-minute maximum is fixed.
- Tune and validate automatic transition thresholds, especially walking. Reusing pose checks reduces implementation work but does not establish reliability by itself.
- Mirrored recordings can confuse front/back and left/right. Do not silently flip only the display; any normalization must keep tracking, crops and overlay consistent.
- Container support does not guarantee codec support. Test the chosen browsers and provide clear decode errors; no server transcoding.
- Seek-heavy analysis may be slower on large/long-GOP clips. Verify responsiveness and memory without buffering the entire decoded clip.
- Retain the current pose/model calibration disclaimers. Workflow acceptance is not clinical validation.

## Completion criteria

The start screen offers live webcam and recorded-video upload. Valid seven-action clips are analyzed automatically without photos or manual markers, produce the same report/follow-up experience, and preserve Hi3D approval. Unclear clips fail visibly, the full video remains local and unpersisted, webcam behavior stays unchanged, and tests plus real-clip acceptance pass without unrelated or shared-contract changes.


## Baseline update and UI work (6 December 2026)

The earlier six-action baseline warning is resolved: feat/video-upload was
fast-forwarded to origin/main at e390152 before implementation. The seven-action
protocol is present. Spine UI and processing are now implemented.
Add a source choice at the existing scan start screen, then upload preview,
start, pause/resume, retry/reset and actionable early-end errors. Connect this
only after the sequential upload processor passes quality and walking checks;
reuse existing finish/report/Hi3D quote-and-approve paths. Do not offer a spine
upload control that only runs badminton analysis.


## Implemented integration

`scan/upload-session.js` owns sequential holds/repeats and walking evidence.
`scan/upload-video.js` owns a dedicated, bounded-request WebSocket, cropped
inference and per-run tracker. `body/upload-media.js` and the UI controller in
`body/upload.js` share local preview, validation, cancellation and pause/retry
handling. No shared contract or backend upload endpoint was added.

Confirmation starts after steadiness and 600 ms qualifying evidence; qualifying
candidate time contributes to the hold without buffering pixels. Only successful
repeat measurements enter the report. Invalid pose resets the current attempt
conservatively. If sustained evidence shows that the clip has moved to a later
action, analysis skips the unfinished action, records it as missing, and continues.
At EOF it lists missing actions and asks the user to record them again; incomplete
scans are never summarized or saved. Progress also includes the current
hold/quality hint. The guide recommends 12 seconds for each three-repeat pose to
leave transition time. Walking requires visible legs, relative ankle motion and
torso scale change; completion also requires approach and retreat. These are
heuristics, not proof of walking accuracy or robust camera-motion discrimination
in all clips. Real clips must validate them before release; never lower gates just
to pass a demo.

Both source options are visible at /scan/. Existing finish/summary, History and
personal Hi3D functions are reused. The upload never calls camera capture or uses
webcam force/skip. The processing preview is unmirrored and intentionally has no
skeleton overlay. Progress reports the expected action and completed holds.
