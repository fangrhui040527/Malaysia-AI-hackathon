# Video upload testing handoff — 6 December 2026

## Copy this prompt to the next agent

You are continuing CueLab video-upload verification in
`C:\Users\user\Desktop\Malaysia-AI-hackathon` on branch `feat/video-upload`.
Read AGENTS.md, this handoff, and both plans before acting:
- docs/plans/2026-12-06-scan-video-upload.md
- docs/plans/2026-12-06-badminton-video-upload.md

Inspect git status/log first; preserve any subsequent user changes. Do not assume
that passing synthetic tests proves accuracy on recorded people. Your job is to
review, test both upload flows end-to-end, fix feature-scoped defects, and report
exact evidence and remaining blockers. Do not add General body check upload:
the user clarified that “scan video upload” means the seven-action /scan/ flow.
No other sports are included. Do not push, merge, or pay for Hi3D generation.

## Latest user request: improve scan detection reliability

The user reports that `/scan/` video detection still fails frequently. A shared
screenshot showed progress at about 23 seconds, still on “Face the camera · 2 of
3 holds complete,” while the clip had moved to another action. The user wants
analysis to continue through the rest of the clip, then request retakes of only
the missing action(s); already measured actions should be retained in memory.
The missing-only retake flow was just added and needs real-clip verification.
A concrete weakness was also found: transition recognition previously reused
strict measurement checks, so a later pose could fail to register when it was
too far away or still moving. Transition signals are now separate from
measurement quality gates; verify this against the user's actual clip.

Prioritize diagnosing this with a user-approved local MP4/WebM recording, not
loosening thresholds until synthetic fixtures pass. Ask which actions and holds
the user expects in the clip and compare detected transitions, holds, and quality
replies against those observations. Add focused regression cases for the observed
failure and any related false transitions. Preserve the existing hold/repeat and
quality requirements; never count an ambiguous or missing action as passed.
Keep the full video local and ephemeral; do not download clips or send footage to
external services. Report the exact clip/browser/service setup tested and any
remaining accuracy gap. If no suitable local clip is available, ask the user for
one before claiming detection reliability.

## Agreed behavior

1. Spine /scan/: Live webcam scan and Upload recorded video. One continuous clip:
front stance, side stance, back stance, left bend with back facing camera, right
bend with back facing camera, face camera with arms out at shoulder height, then
lower arms and walk toward the camera and return. Automatic detection; no photos
or manual timestamps. Hold/repeat/quality requirements are unchanged: 2-second
holds, 1.5-second rests, at least six passing inference replies per repeat;
front/side/back/arms each three repeats, bends two each, walking six seconds.
The guide recommends about 12 seconds per three-repeat pose, 7 per bend and at
least 8 seconds of walking with both feet visible and a stationary camera.
Track all seven actions independently on every pose frame, even when the user
performs them out of the guide's order. Each action keeps its own hold, repeat,
rest and quality-passing measurements; ambiguous frames are not assigned. At EOF
prompt the user to upload a retake containing only actions with remaining holds,
listed in protocol order. Merge only derived frames in browser memory and reuse
the scan session ID. Do not summarize or save an incomplete scan. No force/skip
controls for uploaded clips.

2. Body check /body/: Guided checks → Badminton → Upload a video. Preserve camera
and demo choices. Use the existing browser MediaPipe lunge detector, rules,
symmetry/fatigue and reports. Stop at 10 detected completed lunges, EOF, or 90
seconds of active clip time after valid setup. Detected is not the same as usable.
10 usable gives the normal report; 1–9 gives a limited report; zero gives retry
without a successful report/save. No rally analysis or player selection.

3. Both: MP4/WebM, recommend 60–90 seconds, reject duration over 120 seconds or
size over 500,000,000 bytes. Validate actual decode and dimensions. Browser-local
preview, start from beginning, pause/resume, retry/reset/back, clear errors,
non-looping input and resource cleanup. No in-page video recording.

4. Privacy: full clip never uploaded or stored. Badminton inference stays in the
browser. Spine sends only cropped JPEG samples to same-origin local /ws/infer,
maximum 15 samples per clip second and approximately 15 requests per wall-clock
second, one request outstanding. A dedicated socket correlates session, step
and media timestamp; no external person-frame provider. Reports contain derived
data only. Hi3D receives existing rendered spine-model snapshots, never footage,
and requires the existing explicit points quote approval. Test Hi3D with mocks.

## Implementation map

- body/upload-session.js: file/metadata limits, real lunge-engine orchestration,
  detected/usable counts and bounded stop conditions.
- body/upload-media.js: object URL lifetime, decoded seeks, pause gate and ordered
  sampling. Shared by both flows.
- body/upload.js: shared upload UI lifecycle and badminton runner. Fresh tracker
  per attempt; bounded worst-rep replay. Optional run/describe adapters support scan.
- body/index.html, body.css, app.js: badminton choice, preview and controls,
  results/persistence/export coverage, limited-evidence messaging/local coaching.
- body/share.js: limited coverage on cards; limited sessions cannot imply
  improvement versus past sessions. reports.py preserves the warning in History.
- body/capture.js: existing helpers exported, replay mirror defaults unchanged;
  uploaded replay uses original orientation.
- scan/upload-session.js: independent per-action hold/repeat state, staging of
  passing measurements, overlap exclusions, steadiness and upload-only walking
  heuristics.
- scan/upload-video.js: fresh tracker and dedicated WebSocket, cropped local
  inference, rate limit, request matching, EOF and payload-size guard.
- scan/index.html, styles.css, app.js: source choice and recording directions,
  adapter into existing finish → /summary → showResults → History/Hi3D paths.
- tests/js/badminton-upload.test.mjs, upload-media.test.mjs,
  upload-integration.test.mjs, scan-upload-session.test.mjs, scan-upload.test.mjs;
  tests/test_upload_reports.py and updated tests/test_scan_page.py.

Shared body/contract.js, contract.py, protocol.js, sports detectors/rules and
Hi3D backend were not changed. The feature was authorized to own narrow UI,
processing, reports, tests and docs integration across the older ownership table.

## Verified so far

- Branch was created as requested and fast-forwarded to origin/main e390152 before
  implementation (then 0/0 divergence). Recheck current refs; do not overwrite work.
- Dependencies installed with `uv sync --locked --all-groups`; no lockfile change.
  Node 22 is available; no npm/bundler dependency was added.
- `node --test tests/js/*.test.mjs`: 137 passed.
- After independent per-action scan tracking: `node --test tests/js/*.test.mjs`:
  142 passed, 0 failed.
- `.venv/Scripts/python.exe -m pytest -q`: 290 passed, 3 skipped.
- JS syntax checks and git diff --check passed.
- Independent scan-session tests pass: ordered and out-of-order actions, partial
  per-action progress, quality gates, missing-only retakes and walking heuristics.
- Browser smoke checks confirmed both entry points and upload screens, instructions,
  disabled start/pause before selection, and visible reset/back controls.
- Browser smoke checks used a static server on 127.0.0.1:8000, not the model-backed
  service. They do NOT verify real inference, saving or Hi3D end-to-end.
- No real-person clips were processed. No paid Hi3D generation was started.

Windows sandbox caveat: sandboxed Python runs stalled or reported a FAISS DLL
initialization error. Running the same suite with approved escalation passed.
The current sandbox also denied access to the local 127.0.0.1:5173 service, so
the supplied clip still needs real inference validation after loopback access is
allowed. An approved static server on port 8000 was used for browser smoke tests.
Do not misreport these sandbox failures as feature defects. A static preview
server may remain running; inspect before starting another.

## Required next-agent work

1. Review code for bugs before changing anything. Focus on generation/cancellation
   races, tracker/socket lifetime, stale replies, no request overlap, preview versus
   analysis, seek ordering and media-time versus wall-clock-time handling.
2. Run the full JS/Python suites; use approved escalation if sandbox interference
   repeats. Record exact commands/results and inspect skipped tests.
3. Start the real service using existing local model assets. Ask before downloading
   datasets or test recordings. Do not fetch private clips or commit personal media.
   If model assets or suitable clips are absent, request the missing inputs and
   clearly identify the resulting acceptance gap.
4. Test browser MP4 and WebM: valid clips, exact/over file and duration limits,
   empty/corrupt/audio-only/unsupported codecs, portrait/landscape, preview seeking,
   duplicate start clicks, pause during sampling and while awaiting inference,
   reset/back during tracker loading, mid-run replacement via reset, retry after
   failure, EOF mid-action, and navigation/page exit. Check memory/resource cleanup.
5. Spine real clips: verify all seven actions, repeats and quality gates; omitted,
   reversed or too-short actions must fail without report/save. Test raised arms
   during neutral front, bends during neutral back, poor light/occlusion, loss of
   pose and incomplete walking. Stationary stance, sway, arm lowering, camera pan/
   zoom and occluded feet must not fake walking. Check approach AND return. The
   walking thresholds are initial heuristics and must be reviewed against real
   footage; do not quietly loosen gates or substitute presence-only walking.
6. Badminton real clips: compare detections with human counts. Test 10 good reps,
   short sets, 10 detected with failed quality, zero usable, unfinished final rep,
   extra reps after target, one-sided sets and the 90-second active limit. Confirm
   missing symmetry/fatigue evidence never becomes a confident balanced/steady claim.
7. Inspect network and storage: no clip upload/persistence, no external frame calls,
   no camera permission for upload. Spine cropped /ws/infer requests only, <=15 fps,
   one outstanding, stale/incorrect responses ignored; timeout/disconnect fails
   cleanly. Slow service must not skip recorded evidence or advance clip time.
8. With a test profile, verify exactly one saved report; reopen History and check
   limited evidence remains visible. Verify print, JSON, share cards and eligible
   bounded worst-rep replay, including unmirrored alignment. Spine results should
   retain conditions, explanations, 3D view, similar scans and data download.
9. Mock Hi3D unavailable, quote, insufficient points, decline, approve failure and
   generation completion/model switching. Confirm no approve request or charge
   without explicit approval. Never use person frames for the quote.
10. Regression: normal spine live webcam steps/force/skip/retry, badminton camera,
    demos, other sports and General body check remain unchanged. Check consent and
    safety prerequisites; do not add a new general-body upload mode.
11. Fix feature-scoped defects with focused regression tests, update both plans and
    this handoff, and commit small changes with the required trailer:
    Co-Authored-By: OpenAI Codex <noreply@openai.com>
    Report what actually passed, actual clips/browsers used, limitations, and
    whether release acceptance is met. Do not claim full completion from mocks alone.

Commands:
```powershell
node --test tests/js/*.test.mjs
.venv/Scripts/python.exe -m pytest -q
.venv/Scripts/python.exe -m spine_service.app --port 5173
git diff --check
```
