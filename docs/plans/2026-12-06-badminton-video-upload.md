# Badminton lunge video upload implementation plan

Status: implementation and UI integration completed on feat/video-upload; automated checks pass. Real-recording acceptance is pending. See docs/codex/video-upload-handoff.md.

## Agreed scope

The user selected badminton first, reusing the existing lunge checks. Preserve the current live camera option and add **Upload recorded video** for badminton. No new badminton movements, match/rally analysis, player selection, mandatory timestamps, or in-page video recorder.

Decisions confirmed in this conversation:

- Match the live scanner's rep target: stop after the first 10 completed detected reps, rather than analyze every rep in the file.
- Accept MP4 and WebM, with maximum duration 120 seconds and maximum size 500,000,000 bytes (500 MB).
- Show a clearly labelled limited report when there are fewer than 10 usable reps. Zero usable reps produces a retry message, not a successful report.
- Reuse existing lunge detection, knee/ankle rules, symmetry and fatigue calculations, result presentation and follow-up options wherever evidence is sufficient.
- Keep the full clip in the browser and do not persist or upload it. Badminton pose analysis already runs entirely in the browser; it does not need the spine scan's local `/ws/infer` service.

Related plan: [Spine scan video upload](2026-12-06-scan-video-upload.md). Share file-validation/lifecycle patterns only where useful; the processing protocols differ.

## Existing implementation

- `spine_service/static/body/contract.js`: badminton maps to `lunge`; the drill requires a front view and visible feet. The instruction is to lunge forward and step back ten times.
- `spine_service/static/body/capture.js`: loads MediaPipe, checks setup, counts down, pushes frames to the session engine, targets 10 reps, and ends a lunge session after 90 seconds if the target has not been reached. A same-origin `?video=` rehearsal input exists, but loops the source and is not a normal file-upload interface.
- `spine_service/static/body/drills.js`: detects lunge start, deepest/bottom position, and return. Existing segmentation uses knee flexion above 45 degrees to start, a reversal from peak flexion to identify bottom, and below 20 degrees to finish.
- `spine_service/static/body/session.js`: computes metrics and per-rep quality, records lead side, calculates symmetry only when both sides have data, and requires at least six usable metric samples for its fatigue comparison. Frame timestamps must increase; gaps above 400 ms reset active detection.
- `spine_service/static/body/data/rules.json` and `rules.js`: repeated knee-valgus and ankle-roll rules. Knee flags require at least three threshold-crossing reps; ankle flags require four and remain low-confidence. Rules filter unusable reps; they do not require ten reps before every possible flag.
- `spine_service/static/body/app.js`: evaluates session flags, renders bone highlights/coaching/exercises/replay, and saves derived body-session data to History when a profile is selected.

Important distinction: the live stop condition counts completed detected reps (`session.reps.length`), which can include quality-failed reps. The upload should preserve that stop condition while reporting **detected** and **usable** counts separately. Do not describe ten detections as ten reliable measurements.

## User flow

1. Select **Badminton**, complete the existing profile/safety inputs, then choose **Live camera** or **Upload recorded video**. Keep the existing demo available without redesigning it.
2. For upload, show a guide for one person performing front-view lunges with their feet visible. Recommend around ten repetitions in good light; explain that both sides need usable repetitions for a left/right comparison.
3. Select an MP4/WebM. Validate duration, size and decoding, then preview locally. No camera permission or timestamp marking is needed.
4. Click **Analyze video**. Scan for a usable setup and automatically detect lunges with the existing session engine. Show playback/analysis progress plus detected and usable rep counts. Allow pause/resume and cancel/reset.
5. Stop at ten completed detected reps, EOF, or the live drill's 90-second active-session limit, whichever happens first. Interpret the 90-second limit in clip time, starting when valid setup starts the analysis session; the file itself may be up to 120 seconds. Omit the live voice countdown so it does not consume recorded movements.
6. With ten usable reps, present the normal badminton results. With one to nine usable reps, present a limited report with the actual sample count and missing analyses clearly explained. With zero, explain the failure and offer retry/replacement without saving a successful result.
7. Keep the existing eligible 3D bone view, coaching, exercises, in-memory worst-rep replay and History behavior. No personal Hi3D spine quote is added to sports; that is an existing spine-scan-specific flow.

## Files and ownership

This spans the app integration owner and Codex B's sports engine/replay ownership in `docs/plans/2026-12-05-fullbody-mvp.md`. Assign the work explicitly before implementation; coordinate any required edits rather than changing another task's files implicitly. Shared `body/contract.js` remains read-only and no schema change is expected.

| Likely file | Planned responsibility |
|---|---|
| `spine_service/static/body/index.html` | Badminton source choice, file input, preview, controls and limited-result notice |
| `spine_service/static/body/body.css` | Upload and status presentation |
| `spine_service/static/body/app.js` | Upload dispatch and normal/limited/failed result handling |
| New `spine_service/static/body/upload.js` | File validation, source lifetime, sampling, setup and existing session-engine orchestration |
| `spine_service/static/body/capture.js` | Only a small shared helper extraction if needed; preserve live behavior |
| New `tests/js/badminton-upload.test.mjs` | Upload lifecycle, rep/time limits, quality outcomes and integration with engine |
| Existing `tests/js/session.test.mjs`, `tests/js/rules.test.mjs` | Regression checks; add focused cases only when needed |

Prefer consuming existing `createSession`, `checkSetup`, `evaluateEvent`, `evaluateSession` and replay APIs over changing drill detectors or rule thresholds. Do not route sports frames through the spine service. Recheck actual report/export paths and tests on the implementation baseline before editing them.

## Implementation tasks

### 1. Validate and preview the file

- Keep the source selector scoped to badminton in the first release; other sport modes retain their current behavior.
- Validate the 500 MB cap, finite positive duration at most 120 seconds, positive video dimensions and actual browser decode support. File-input MIME/extension hints alone are insufficient.
- Reject empty, corrupt, audio-only and unsupported media. Provide bounded metadata/decode timeouts and clear errors; unknown duration cannot bypass the cap.
- Use a non-looping object URL and preview controls. Do not send frames to analysis until Start. Do not store the file, object URL, filename or video thumbnails in reports, browser storage or logs.
- Test exact cap boundaries, missing MIME, decode errors and replacement during metadata loading.

### 2. Feed the current sports engine automatically

- Use MediaPipe landmarks and world landmarks from each distinct decoded sample and call `createSession({mode: 'badminton', drill: 'lunge', ...})` with existing rule callbacks and actual aspect ratio.
- Use decoded media time for session frames, rep duration and the 90-second active limit. Keep MediaPipe timestamps strictly increasing. Pause/wall-clock processing delay must not create a false session-engine gap or consume clip time.
- Start with the existing frame cadence (roughly 30 pose samples per clip second) and bounded decoded-frame processing. The sports engine does not have the spine service's 15-fps inference-transport cap. Retain bounded replay sampling and benchmark responsiveness.
- Scan leading frames until the existing front-view/feet/setup requirements pass. Skip the webcam countdown and spoken instructions without skipping recorded lunges.
- Use existing detectors, metrics, per-rep quality, rules and thresholds unchanged. Do not count an unfinished lunge at EOF as a completed rep.
- Stop immediately after the tenth completed detection, preserving live semantics even if some detected reps fail quality. Also stop at EOF or 90 seconds of active clip time. Never loop to manufacture more repetitions.
- Return the existing session shape (`mode`, `demo: false`, `blocks`, optional `replay`) to the app, with upload-only coverage information maintained separately from shared engine contracts.
- Test rep counting against annotated lunge clips and existing synthetic sequences, including ten detected but fewer than ten usable reps.

### 3. Pause, retry, cancel and replay

- Pause stops sample scheduling and playback progression; resume processes the next distinct sample. Preview seeking is allowed; seeking during analysis requires restarting the attempt.
- Retry starts a fresh tracker/session/recorder from the beginning. Run-generation guards prevent callbacks from replaced files or canceled attempts reaching results.
- On EOF, stop scheduling and finalize once. Show actionable failure for lost pose, wrong view, hidden feet, decode failure or no completed usable lunges.
- Reuse the bounded in-memory worst-rep replay where available. Use the same media-time basis for engine events and replay frames. Only quality-usable reps should be presented as measured examples.
- Clear unselected replay frames, timers, listeners and media references; release tracker resources and revoke object URLs when ownership ends. The final selected replay may stay only until it is closed, reset or the page exits. Never persist video/replay pixels.

### 4. Results with honest evidence coverage

- Count usable reps from successful per-rep quality and usable event metrics, not just total detections. Show both counts when they differ.
- Ten usable reps use normal results. One to nine use an explicit message such as: "Limited assessment: 6 usable lunges out of 10 detected. More clear repetitions are needed for a full set."
- Existing rule `min_count` requirements still apply. Do not lower them to generate feedback, and do not interpret an empty flag list as proof of good form when evidence is limited.
- Suppress affirmative "steady", "balanced", "all good" or equivalent claims for analyses without sufficient evidence. Symmetry requires both sides; fatigue requires the current six usable metric samples. Say "not assessed" where unavailable.
- Reuse existing flags, exercises and coaching when supported, with the limited-evidence notice visible alongside them. Keep the notice/counts visible when reopening or exporting a saved limited result, using existing derived stats/report fields where supported. Confirm persistence capacity before implementation; do not silently modify shared schemas or lose the warning on save.
- Zero usable reps must not call the successful report/save path. Retry and file replacement remain available.
- Guard finalization/save against repeated EOF events or clicks. Preserve the current profile/safety/consent prerequisites and derived-data-only API payloads.

## Verification

Focused tests:

- MP4/WebM, exact 120-second/500 MB boundaries, malformed files, unsupported codecs and metadata failure.
- Setup and feet visibility, automatic lunge detection with no manual markers, and EOF mid-rep.
- Stop at ten completed detections rather than ten quality-passing reps; ignore the eleventh rep. Preserve the 90-second active limit with media timestamps.
- Ten usable, one to nine usable and zero usable outcomes; ten detections with failed quality must not show a full-quality assessment.
- Rule count thresholds unchanged; missing side cannot appear symmetric; fewer than six usable fatigue measurements cannot appear steady.
- Pause/resume, slow decoding, duplicate frames, retry, cancellation and replacement cannot duplicate reps or save stale results.
- Browser-only sports inference: no `/ws/infer` calls, no external person-frame requests and no file/replay persistence.
- Replay timing, resource bounds, object URL cleanup and exactly-once result/save.
- Existing live webcam and unrelated sport modes unchanged; limited coverage survives save/reopen/export where supported.

Implementation-time commands:

```powershell
node --test tests/js/badminton-upload.test.mjs tests/js/session.test.mjs tests/js/rules.test.mjs
node --test tests/js/*.test.mjs
.venv/Scripts/python.exe -m pytest -q tests/test_scan_page.py tests/test_history_api.py tests/test_coach.py
.venv/Scripts/python.exe -m pytest -q
.venv/Scripts/python.exe -m spine_service.app --port 5173
```

Confirm these files exist on the implementation baseline. No commands above were run when writing this plan.

Manual acceptance uses locally supplied one-person front-view lunge recordings in both formats: a clear ten-rep set, a shorter set, left-only/right-only sets, hidden feet, wrong view, a clip ending mid-rep and a clip longer than the ten-rep target. Compare detection counts with human counts; verify processing after pause, saved limited-result wording and replay alignment. Inspect network and storage, then repeat the existing live badminton flow. Ask before downloading any test recordings and never commit personal clips.

## Remaining implementation risks

- The existing lunge detector's real-clip accuracy is not established merely by reusing it. Bad views or occlusion may correctly lead to a limited report or retry.
- Different browsers support different codecs inside MP4/WebM. Reject unsupported files clearly rather than introducing server transcoding.
- High-resolution or long-GOP recordings may process slowly. Bound memory and preserve sample order instead of skipping temporal evidence silently.
- Existing report headlines and saved-stat representations need careful integration so incomplete evidence never becomes a confident clean result after saving.
- Shared-helper extraction must not change webcam behavior or introduce ownership conflicts.

## Completion criteria

Badminton offers live capture and local file upload. Upload automatically analyzes the existing lunge drill, stops using the live count/time semantics, distinguishes complete/limited/no-evidence outcomes, preserves supported sports reporting and replay, and keeps video in browser memory only. Focused tests and real-clip acceptance pass; no shared-contract or unrelated sport changes are required.


## UI integration implementation (6 December 2026)

The feature owns narrowly scoped edits to body/index.html, app.js, body.css,
share.js and capture.js plus new upload modules and focused tests. The user
explicitly requested this UI integration; the shared contract remains read-only.

- Add Upload a video beside Start with camera for Guided checks → Badminton.
  Reuse the existing safety/consent validation before enabling either action.
- Open a dedicated screen with recording directions, file limits and privacy
  wording. Show an unmirrored native video preview, file chooser and status.
- Wire Start analysis / retry, Pause / Resume, Reset video and Back to setup.
  Start always processes from the beginning. Disable seeking and replacement
  during analysis; reset/back cancel outstanding work and release the blob URL.
- Feed ordered decoded frames through the existing browser pose tracker and
  lunge engine. Reuse bounded worst-rep replay with the original orientation.
- Use existing results, profile save, print and data export. Include usable and
  detected counts in saved stats and share cards. Limited results use existing
  local coaching rules and must not claim clean form or improvement over history.
- Verify invalid files, no usable reps, limited sets, successful completion,
  pause/cancel during loading and sampling, retries, and resource cleanup.
  Run all JS tests and Python tests, then a real-browser smoke test and local
  MP4/WebM acceptance. Synthetic tests do not establish real-clip accuracy.

Spine upload is implemented separately at /scan/ under the spine upload plan;
the badminton screen uses only its browser lunge engine.
