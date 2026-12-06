# CueLab spine inference service

Local GPU inference, six-step posture proxies, quality gates, illustrative bone rotations, WebSocket transport, and scan summaries. Implements the supplied [inference-service plan](docs/superpowers/plans/2026-12-04-spine-inference-service.md) and [design](docs/design/cuelab-spine-design.pdf).

## Run in this workspace

```powershell
cd 'C:\Users\USER\Desktop\Malaysia AI Hackathon\cuelab-spine'
.venv/Scripts/python.exe -m spine_service.app
```

Open [the interactive test bench](http://127.0.0.1:8001/debug), click **Load public sample**, **Connect**, then **Run six-step replay**. The test bench does not activate the camera. It exercises real inference on image replay; it does not verify whether the image matches each selected pose.

## Guided scan (webcam)

Open [the guided scan](http://127.0.0.1:8001/scan/), check the setup card, and click **Start scan**. The page walks one person through seven steps with large on-screen instructions and spoken cues: face the camera → turn sideways → back to the camera → bend to the left → bend to the right → arms out → walk toward the camera. MediaPipe Pose in the browser checks framing, orientation, stillness and, for the side bends, that the upper body leans at least 10° the right way; each step advances automatically after a steady 2-second hold (three holds per standing step, two per side bend, one 6-second walk). The side bends replaced the forward bend (Dec 2026); the service still accepts `forward_bend` frames from older clients. If a step will not pass after 10 seconds, **Space** captures anyway and **S** skips. Results show a plain-language card per region.

- Offline venue: run `uv run python -m scripts.setup_scan_assets` once to keep MediaPipe in `spine_service/static/scan/vendor/` (git-ignored). Without it, the page loads MediaPipe from the jsDelivr/Google CDN.
- Rehearsal without a person: `/scan/?source=<image or video URL>` replaces the webcam, e.g. `/scan/?source=/debug/sample`.
- Pose-check thresholds live in `spine_service/static/scan/protocol.js` and are tested only on synthetic landmarks. Tune them after the first real-person run.

The service binds only to `127.0.0.1:8001`. Use `--device cpu` for explicit CPU operation. CUDA failures are not silently accepted as CPU operation.

## Saving and downloading reports

Signed-in results are kept only when the person presses **Save to My reports** on the spine scan or body check results (`static/app/save-button.js`); pressing it again for the same result keeps one report. Signed out, the button reads **Sign in to save**; demo data and failed scans can't be saved.

- **What is saved** (`static/app/report-data.js`, in this browser's storage for the demo accounts, latest 60 reports): spine scan: the full summary (every condition with level, angle and reasons, every body-area measurement, **each spine bone's tilt**, the spine line from behind, side bending, skipped steps) and the explanations the person opened; body check: every finding, the stats, the coach's advice and chosen exercises, and the start-screen answers (general check: its movement ranges and summary sentences). Never video, images or raw camera frames.
- **My reports** (and the doctor's Shared reports) show the findings plus the spine line, side bending and a **Spine bones** table in plain names, or the session numbers, advice and exercises.
- **Download PDF** opens `/app/report-print.html#<id>`, an A4 copy, and the browser's print dialog (choose *Save as PDF*). **Download data** saves `CueLab <title> <date>.json`: readable sections first, then the full saved record (`format: "CueLab report"`, `version: 1`).

## Sharing with a doctor

A doctor sees a report only when the person **sent it** to them, or while the person **shares their report history** with that doctor (`doctorAccess` in `static/app/store.js`, used by Shared reports and the PDF page).

- **Share my report history** appears on each *accepted* appointment (Appointments page). After a confirmation the doctor can browse every saved report, including ones saved later, until the person presses **Stop sharing**, which ends that access at once. Reports sent one by one stay with the doctor.
- The doctor's Shared reports gets a patient filter ("· full history" marks patients who share), and each report says "Sent to you" or "From shared history". Other doctors see nothing.
- Agreements are stored as `{ userId, doctorId, since }` under `cuelab.historyShares` (demo storage, as the rest).

## Wording for people

Everything a person reads uses one plain, professional vocabulary: results are **findings** (never "flags"), and every level is shown as **Within typical range · Worth monitoring · Check-up recommended · Not measured**. Medical terms appear only in brackets after the everyday words, e.g. "Sideways curve of the spine (scoliosis)". The words live in `spine_service/static/app/wording.js` (pages; import it as `../app/wording.js`) and `spine_service/wording.py` (saved reports, coach fallbacks, AI instructions); `tests/test_wording.py` keeps the two identical, and `tests/js/wording.test.mjs` scans every user-facing page, script and data file for "flag", old level labels, shorthand ("reps", "±", "L/R") and medical terms outside brackets. Internal names (`flags`, `watch`, `check`) and the data format are unchanged.

## Spinal conditions (camera screening)

The results screen lists named conditions, each with an estimated angle and a level (low / possible / likely / not measured): scoliosis, uneven side bending, rounded upper back (kyphosis), deep lower-back curve (lordosis), flat lower back, forward head posture and pelvic tilt. These are camera estimates for screening, not diagnoses; only an X-ray can confirm a curve and its Cobb angle.

- **Scoliosis** (`spine_service/scoliosis.py`): each back-view frame carries `back_profile`, the 7 spine points in the neck-to-hip frame (% of trunk length, x toward the person's right). The summary takes the per-point median, finds curves (offsets beyond 1.5% of trunk length), and reports the pattern (straight, C or S), each curve's direction, apex (upper / mid / lower back) and a Cobb-style angle between the most-tilted segments above and below the apex.
- **Side bending**: each side-bend frame carries `side_bend_deg`, the tilt of the neck-to-hip spine line from vertical seen from behind (+ = toward the person's right). The summary's `side_bend` holds the median per side (holds leaning the wrong way are ignored) and their difference. The **Uneven side bending** card is low below 5°, possible 5–10°, likely above 10°; when possible or likely, the scoliosis card gets the hint "Bends unevenly to the sides" without changing its level (uneven bending can also come from tight muscles).
- **Rib hump**: the guided scan no longer has the forward bend, so it no longer measures the rib hump. The service still accepts `trunk_rotation_deg` on `forward_bend` frames from older clients and uses it when present.
- **Levels** (`spine_service/conditions.py`, cut-offs in `config/conditions.json`, uncalibrated): scoliosis is possible from 10°, likely above 20°, and at least possible with a rib hump of 7° or more (older scans). Side-view conditions use the `config/thresholds.json` bands (normal → low, watch → possible, check → likely); flat back is flagged below 5°.
- **Display**: condition cards, a back-view diagram of the spine line with apex and end-plate lines (`static/scan/curve-diagram.js`, sideways offsets drawn ×2), and the 3D spine posed with the back-view sideways bend. **Pose from my scan** turns to the back view when scoliosis is flagged.
- Contract: `back_profile`, `trunk_rotation_deg`, `side_bend_deg`, `side_bend` and `conditions` are optional additions to SpinalStatus 1.0, and `side_bend_left` / `side_bend_right` are added steps; frames without them still summarize, with those conditions marked not measured. `SCAN_STEPS` in `contract.py` is the guided scan; a summary missing any of them is marked `incomplete_scan`.

## Profiles and history (SQLite + FAISS)

Pick or create a profile under **Save results to** on the spine scan or body check start screen; results are then saved for that person. **Don't save (guest)** keeps nothing. [The history page](http://127.0.0.1:8001/history/) lists a profile's sessions, opens their reports, finds similar spine scans and searches reports by meaning; **Delete profile** removes the profile with every session, report and search entry.

- **SQLite** (`data/cuelab.db`, git-ignored; `spine_service/store.py`) is the source of truth: profiles, sessions (spine or body, model, quality), every bone's rotation, region statuses, named conditions, the full scan summary, body flags/answers/coach advice, plain-text reports, and a copy of every vector.
- **FAISS** (`data/faiss/`, `spine_service/vectors.py`): `spine_shape.index` (exact L2 over bone angles, region angles, back profile and rib hump with fixed scales) for "similar spine shapes"; `report_text.index` (exact cosine over report embeddings) for search and coach memory. Both are rebuilt from SQLite when missing or out of step.
- **Embeddings**: run `uv run python -m scripts.setup_embedder` once (all-MiniLM-L6-v2 ONNX, pinned revision, ~90 MB, Apache-2.0; hashes in `config/embedder.json`). It runs locally on onnxruntime. Without it, storage and similar scans still work, search answers 503, and coach memory uses the most recent reports.
- **Coach memory**: with a profile chosen, `/coach` and `/coach/ask` add that person's 3 most relevant saved reports (text only) to the request; Claude may note progress but cannot change today's flags. Answers to follow-up questions are stored with the session.
- Routes: `GET /history/status`, `GET|POST /profiles`, `GET|DELETE /profiles/{id}`, `GET /profiles/{id}/sessions`, `POST /sessions/spine`, `POST /sessions/body`, `GET /sessions/{id}`, `GET /sessions/{id}/similar?scope=mine|all`, `GET /search?q=&profile_id=`. Writes are accepted only from the local UI origin. `--data-dir` moves the store.
- This is personal health data in an unencrypted local file with no passwords: use it on a machine you control, and delete profiles when they are no longer needed.

## Own 3D spine per scan (Hi3D)

Every scan still starts from the same standard spine (`spine-parts.glb`), bent and coloured by the scan. When the scan is saved to a profile and Hi3D is connected, the results screen can also make **that scan's own 3D spine** with Hi3D:

1. The page takes four pictures of the standard spine bent at the scan's real angles (front, back, left, right; plain bone on white, the same views the standard spine was made from). No picture of the person is sent.
2. The service uploads them and asks Hi3D for the price (free): v3.0 "quality", shape only, private, currently 30 points.
3. Nothing is charged until the person presses **Approve N points** (Hi3D requires approval of each price). Then Hi3D makes the model in a few minutes; the page shows progress.
4. The model is saved as `data/personal/<session>.glb` and linked to the scan in SQLite (`personal_models`). The 3D viewer switches between **Standard spine** and **Your own 3D spine**; the history page shows it per scan. Deleting the profile deletes the files. Jobs still running when the service stops are picked up again on start.

The own spine is a picture for explaining the result: Hi3D may smooth the curve, and the measured angles still come from the scan. First real run (2026-12-05, 30 points, test S-curve): ready in about 5 minutes; a 34 MB single-mesh GLB (2 million triangles, no surface normals, so the viewer computes them); the side-view curves were kept, the mild sideways S-curve came back weaker. Routes: `GET /sessions/{id}/personal-spine`, `POST …/personal-spine/quote` (four base64 PNGs), `POST …/personal-spine/approve` (`quote_id`), `GET /sessions/{id}/personal-spine.glb`. Code: `spine_service/personal.py`, `snapshots()` in `static/scan/spine3d.js`.

## 3D spine and Hi3D

The results screen and [the 3D spine page](http://127.0.0.1:8001/scan/spine.html) show a three.js spine model (three 0.170 from the jsDelivr CDN). Regions marked "keep an eye on" or "check" are tinted; **Pose from my scan** applies the scan's bone rotations to the model. `spine.html` reads `?summary=<SpinalStatus JSON URL>` or the last scan saved in this browser.

- Models live in `spine_service/static/scan/models/`; the first that exists wins: `spine-parts.glb` (Hi3D split, 55 parts, meshopt-compressed, committed), `spine-hi3d-preview.glb`, `spine-hi3d.glb` (both git-ignored; download from the Hi3D task outputs (`get_task_outputs`) or the model page). Without any model the cards still show and the viewer says the model is missing.
- **Pose from my scan** turns to the side view and shows: a faint blue outline of the reference shape; each piece coloured by how far it is angled (the neck by its scan result); a label with the real angle for every angled piece (T1-L5, pelvis); and the neck's forward lean as a line against a dashed vertical, matching the measured neck angle (ear over the neck base). **Angles** draws them Real, ×2 (default) or ×3; labels always show the measured values. **Neck close-up** zooms on the neck.
- The model has no skull, so the head position is shown by bending C1-C7 until the neck line matches the reading. The model's own neck leans back 13.4° by this measure, so the neck bends noticeably even for a typical reading.
- The split parts are not one per vertebra (some merged, discs separate, pelvis in pieces), so parts are mapped to regions and levels by height bands (`spinemap.js`). Posing is illustrative.
- Hi3D connection: the setup card has **Connect Hi3D**. The service is an MCP client of `https://agent.hi3d.ai/mcp` (OAuth with PKCE; the user signs in on Hi3D). Tokens stay in `.hi3d/session.json` (git-ignored) and are never sent to the page. Routes: `GET /hi3d/status`, `GET /hi3d/connect`, `GET /hi3d/callback`, `GET /hi3d/tools`, `POST /hi3d/call`, `POST /hi3d/disconnect` (the POST routes accept only the page's own origin). Hi3D generation costs points: quote first, then create with `confirmed: true` only after the user approves the amount.

## Reproduce setup

```powershell
uv sync --python 3.11 --locked
uv run python -m scripts.setup_model
uv run python -m scripts.setup_samples
uv run python -m scripts.setup_embedder   # optional: report search and coach memory
uv run python -m spine_service.app
```

Only setup downloads dependencies, a pinned model checkpoint, and optional public samples. Inference has no network calls. The model is kept in `models/`, and its source revision/hash in `config/model.json`. The local Python runtime used during development is in `../.tools/python/`; the project environment is `.venv/`.

SpinePose weights are [CC-BY-NC-4.0](https://huggingface.co/dfki-av/spinepose); this implementation is for the hackathon/research demo. The pinned library is [SpinePose 2.1.0](https://pypi.org/project/spinepose/2.1.0/).

## Verify

```powershell
uv run pytest -q
node --test tests/js/protocol.test.mjs tests/js/spinemap.test.mjs
uv run python -m scripts.validate_stream 'fixtures/synthetic/*.jsonl'
uv run python -m scripts.real_model_check
uv run python -m scripts.bench artifacts/public-samples/000000000785.jpg
# With the server running:
uv run python -m scripts.simulate_client artifacts/public-samples/000000000785.jpg
```

On this Windows Codex sandbox, Python's asyncio socketpair hangs unless transport tests run with approved loopback access. An ordinary local terminal is unaffected. Test output is recorded in [the testing report](docs/testing.md), with raw JSON reports in `artifacts/`.

## Live recording later

Inputs must contain **one person crop**, with the requested pose, sufficient light, and the relevant landmarks visible. The production browser is responsible for person detection, framing, orientation and gesture checks. The adapter deliberately skips a redundant detector. A raw multi-person camera scene is not a supported input.

```powershell
uv run python -m scripts.live_debug side_stance
uv run python -m scripts.record_stream side_stance 100 fixtures/adult-side-run1.jsonl --session adult-run1 --source 0
uv run python -m scripts.record_stream side_stance 100 fixtures/adult-side-run2.jsonl --session adult-run2 --source 0
uv run python -m scripts.calibrate fixtures/adult-side-run1.jsonl --compare fixtures/adult-side-run2.jsonl
```

The recorder writes status JSON only; camera pixels are not saved. A recording refuses to overwrite an existing file. `--source` also accepts an image or video path. Stand alone with the body filling the frame for the simple camera tools; use person crops for production integration.

Thresholds remain **uncalibrated demo values** in `config/thresholds.json`. Calibration tooling reports descriptive variability and does not automatically change thresholds. Human repeatability scans and threshold review are still required. Confidence is a clipped SimCC peak score, not a calibrated probability. These 2D proxies and resampled bone rotations do not establish anatomical or clinical accuracy.

## Integration and remaining work

- [Transport, schema, regions, rig conventions and guided scan](docs/contract-notes.md)
- [Testing evidence and limitations](docs/testing.md)
- [Superpowers selection and execution decisions](docs/skill-routing.md)
- [Progress and plan deviations](docs/progress.md)
- [Architecture decisions](docs/decisions.md)

The guided `/scan` page is a working reference for the protocol flow; the 3D spine viewer and Hi3D connection are a working reference too; the production team UI, fine-tuning, and gait model remain separate workstreams. No team messages were sent and nothing was deployed externally.
