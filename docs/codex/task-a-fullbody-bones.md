# Codex task A: full-body 3D bone viewer

You are building one piece of **CueLab**, a webcam posture and sports-movement checker made for a hackathon. **Hard deadline: merge by 6 Dec 2026, 06:00 MYT.** Read this whole file before you start. Also read `AGENTS.md`, `docs/plans/2026-12-05-fullbody-mvp.md` (the overall plan) and `spine_service/static/body/contract.js` (the shared contract, which you must not edit).

## What you are building

A three.js viewer for a **full human skeleton in which every major bone is a separate, named, clickable mesh**. The app uses it to show **which specific bone a movement stresses**. Examples: during a badminton lunge the right kneecap, shin and thigh bone glow; during a tennis serve L4, L5 and the sacrum glow. It also poses the skeleton from measured joint angles and morphs between "your posture now" and "corrected posture" with a slider.

An existing viewer does the same job for the spine alone: `spine_service/static/scan/spine3d.js` (55-part Hi3D spine, highlighting, labels with leader lines, views, ghost outline, Real/×2/×3 angle scaling). **Read it first and reuse its patterns** (loader setup, MeshoptDecoder, OrbitControls, SVG label overlay, view presets). Do not modify it.

## Deliverables (in this order: each one is useful on its own)

### A1. Procedural skeleton with the full API (fallback; finish this first, about 2 h)
Build the skeleton in code from simple shapes: cylinders with knob ends for long bones, flattened spheres for the pelvis, half-torus arcs for the ribs, stacked small cylinders for the vertebrae. It needs **every id in `BONE_IDS`** (contract.js) and the same API as A2. A working prototype of this already exists. Its approach and proportions are below, in metres, Y up, person facing +Z, **person's left = +X**:

- Vertebrae: L5..L1 at y = 1.00 + i·0.042, T12..T1 at y = 1.205 + i·0.024, C7..C1 at y = 1.49 + i·0.02. Spine z follows a gentle S-curve around z = −0.045.
- Skull centre (0, 1.71, 0.005), radius ~0.09, scaled (0.86, 1, 1.08). Mandible as a box at (0, 1.635, 0.05).
- Ribs: 12 per side, half-torus arcs whose radius peaks at mid-ribcage, centred so their back meets the spine, tilted so the front sits lower.
- Shoulder joint (±0.19, 1.43), elbow (±0.21, 1.13), wrist (±0.23, 0.885). Hip joint (±0.10, 0.92), knee (±0.088, 0.50), ankle (±0.08, 0.085). Patella in front of the knee at z ≈ 0.045. Fibula lateral to the tibia.

This is the guaranteed demo path if A2 runs late.

### A2. Real anatomical meshes from BodyParts3D → `skeleton.glb`
- Source: **BodyParts3D**, CC BY 4.0, by the Database Center for Life Science (DBCLS). Start at https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/README_e.html. Read the README to choose the OBJ archive and the part-name list files (FMA id → English name).
- **Before downloading anything, show the user the exact file names, source URL and total size, and wait for their OK.** Download into `.cache/bodyparts3d/` (git-ignored). Never commit raw downloads.
- Map BodyParts3D parts to contract bone ids **by English name** from the archive's name list ("right femur", "left tibia", "fifth lumbar vertebra" and so on). Don't hard-code FMA numbers you haven't checked against that list. Groups: all carpals, metacarpals and phalanges → `hand_L/R`; all tarsals, metatarsals and phalanges → `foot_L/R`; all ribs plus costal cartilage on one side → `ribs_L/R`; hip bone → `pelvis_L/R`.
- Convert units to metres, Y up, facing +Z, person's left at +X. Total height about 1.75 m with the feet at y = 0.
- Decimate so the whole skeleton is **≤ 300k triangles and ≤ 20 MB** after meshopt compression. Keep vertebrae and the hands and feet recognisable.
- Build a **joint hierarchy** in the glb: each bone mesh sits under a pivot node at its proximal joint centre (pelvis root → femur (hip) → tibia, fibula and patella (knee) → foot (ankle); sacrum → L5 → … → C1 → skull; T1 → clavicle → scapula → humerus (shoulder) → radius and ulna (elbow) → hand (wrist)). Node names = contract bone ids. Pivot nodes = `joint_<name>` (`joint_knee_R` and so on).
- Script: `scripts/build_skeleton.py` (helpers can go in `scripts/skeleton/`). Python 3.11 in `.venv`. You may add **dev** dependencies with `uv add --dev …` (for example `trimesh`, `fast-simplification`). Meshopt compression may use `npx @gltf-transform/cli`. The script must be re-runnable from the cache with one command, and documented at its top.
- Output: `spine_service/static/body/models/skeleton.glb` (committed) and `skeleton.manifest.json`: `{ "source", "licence", "attribution", "bones": { "<bone id>": { "parts": ["<BodyParts3D names>"], "tris": n, "joint": "joint_x" } }, "units": "m" }`.
- Add this to `.gitignore` so the glb is committed: `spine_service/static/body/models/*` then `!spine_service/static/body/models/skeleton.glb` and `!spine_service/static/body/models/skeleton.manifest.json`.

### A3. Viewer module `spine_service/static/body/skeleton3d.js`
```js
import { mountSkeleton } from "./skeleton3d.js";
const v = mountSkeleton(el, { model: "models/skeleton.glb" });   // falls back to procedural if the glb fails
await v.ready;                     // → { source: "bodyparts3d" | "procedural", bones: string[] }
v.setHighlights([{ bone: "patella_R", level: "check", label: "Knee caves in 14°" }, ...]);  // levels from contract LEVELS
v.clearHighlights();
v.focus("patella_R");              // turn and zoom so that bone faces the camera, label on top
v.setView("front" | "back" | "left" | "right");   // "left" = the camera sees the person's left side
v.setPose(skeletonPose);           // contract SkeletonPose typedef; missing joints stay neutral
v.setPoses({ now, fixed });        // two poses for the morph
v.setMorph(t);                     // 0 = now, 1 = fixed, slerp per joint
v.onBoneClick((boneId) => {});     // raycast click; also gives hover feedback (outline or slight brighten)
const png = await v.snapshot({ view: "front", width: 600, height: 900 });  // Blob, for the share card
v.dispose();
```
- Highlight: the bone takes the level colour and pulses (emissive about 0.35 ± 0.3 at 2 Hz). Non-flagged bones stay ivory `#e9e1cd`. Respect `prefers-reduced-motion`: no pulse, solid colour.
- Labels: SVG or HTML overlay with leader lines (copy the approach in `scan/spine3d.js`). Strong style for `check`. Labels never leave the viewport.
- Ghost: faint outline of the neutral pose behind the posed skeleton (as in the spine viewer) so the deviation is visible.
- Exaggeration: `setScale(1|2|3)` multiplies posed angles (Real/×2/×3, as in the spine viewer), capped so joints never fold through themselves.
- Spine detail: accept `setSpine(summaryBones)`, where `summaryBones` is `SpinalStatus.bones` from `/summary` (C1..L5, pelvis, shoulder_girdle, skull, as `[x, y, z]` degrees). Reuse `poseAngles()` from `../scan/spinemap.js`, as the spine viewer does.
- Credit line rendered in the viewer corner: "Bone models: BodyParts3D © DBCLS, CC BY 4.0" (only when the glb source is used).
- Performance: 60 fps on a laptop integrated GPU, load in under 3 s on localhost, no console errors.

### A4. Pose mapping `spine_service/static/body/skeleton-pose.js` (pure, no DOM)
```js
export function poseFromMetrics(metrics) → SkeletonPose     // metrics = contract METRICS keys (any subset)
export function correctedPose(pose, flags) → SkeletonPose   // pull each flagged joint back to its neutral range
export function lerpPose(a, b, t) → SkeletonPose
```
Map, for example, `knee_flex_R` → `knee_R[0]`, `knee_valgus_R` → `knee_R[1]`, `trunk_ext` → spread over L1..L5 and T10..T12 x (backward = negative x, because SpinalStatus x is forward-positive), `neck_fwd` → C1..C7 x (as `poseAngles` does), `shoulder_elev_R` → `shoulder_R[1]`, `pelvis_drop` → `pelvis[2]`. Write the mapping table in a comment at the top of the file. `flags` follows the contract `Flag` typedef (`metric`, `value`, `threshold`, `bones`).

### A5. Demo page `spine_service/static/body/skeleton.html`
Standalone test page with the same import map as `scan/spine.html` (three 0.170 from jsdelivr). It needs:
- buttons for each mode with a sample highlight set: badminton → patella_R, tibia_R, femur_R check/watch; tennis → L4, L5, sacrum, humerus_R; basketball → patella_L, tibia_L; running → tibia_L, tibia_R; swimming → humerus_R, scapula_R; pickleball → radius_R, femur_R; posture → C5, C6, C7, skull
- view buttons, a ×1/×2/×3 toggle and a morph slider driven by a sample "lunge with knee caving" pose → corrected pose
- a click readout showing `boneName(id)` from contract.js, a "Download snapshot" button, and a `?procedural=1` switch to force the fallback

## Tests (must pass)
- `tests/js/skeleton.test.mjs` (`node --test`): `poseFromMetrics` signs and keys, `lerpPose` endpoints, `correctedPose` clears only flagged joints, and every id in `BONE_IDS` is produced by the procedural builder's pure part list (put that list in `skeleton-pose.js` or a small pure module so it can be tested without WebGL).
- `tests/test_skeleton_asset.py` (pytest): if `skeleton.glb` exists, the manifest lists every `BONE_IDS` entry (parse ids from contract.js with a regex, or load a JSON export), the file is ≤ 20 MB, and the attribution text is present. Skip cleanly when the glb is absent.
- Existing suites stay green: `node --test tests/js/*.test.mjs` and `.venv/Scripts/python.exe -m pytest -q`.

## Rules
- Vanilla ES modules, no bundler, no framework, three.js **0.170** via the import map. Match the code style of `scan/spine3d.js`: short functions, comments that explain *why*.
- Only touch the files listed under "Codex A" in plan §3 (file ownership). Never edit `contract.js`, `scan/*`, `app.js` or `coach.py`. If you need a contract change, write it in your handoff note.
- No network calls at runtime except the three.js CDN. No telemetry.
- Work on branch `codex/fullbody-bones`. Make small commits. End every commit message with a blank line and `Co-Authored-By: OpenAI Codex <noreply@openai.com>`.
- Run the server: `.venv/Scripts/python.exe -m spine_service.app --port 5173`, then open http://localhost:5173/body/skeleton.html.

## Done when
1. `/body/skeleton.html` shows the BodyParts3D skeleton (or the procedural one with `?procedural=1`). Every mode button lights the right bones. Clicking any bone names it. The morph slider and views work, and the snapshot downloads.
2. All tests pass.
3. The handoff note at the bottom of this file is filled in: what is done, what is not, the triangle count and file size, the exact download used (name, size, date), and any contract additions you need.

## Handoff note · 5 Dec 2026 (MYT)

- Status — A1–A5 implemented on `codex/fullbody-bones`. Open `/body/skeleton.html` for the anatomical mesh and `/body/skeleton.html?procedural=1` for the procedural rig. Both expose all 55 contract bone IDs. Both support click/focus, highlights and labels, views, scale, spine angles, pose morphing, a neutral ghost and PNG snapshots.
- Asset — 245,002 triangles, 1,155,804 bytes (1.156 MB), 1.75 m standing height and feet at y = 0. Final GLB SHA-256 `73b4cb18b2b9bf1cbf52ea72701beee638849159ed03b06cf1e53ee2fb4d2019`. The approved meshes account for 54 selectable groups. The separate coccyx is a 200-triangle procedural proxy. The IS-A table has no separately named coccyx, and the sacrum OBJ has one main connected body plus tiny surface fragments. The manifest records this exception and lists the actual OBJ English names for every sourced group.
- Coordinates — Source left femur and patella have positive x and the right pair negative x. The right patella lies anterior to the right tibia at a more negative source y. Source z increases from the feet to the skull. Conversion to viewer coordinates is (x, z, −y), followed by uniform scaling and recentering relative to the feet and pelvis. Joint pivots use the transformed bones’ centres and proximal/distal bounds.
- Download — DBCLS BodyParts3D IS-A release 4.0, approved and fetched on 5 Dec 2026 MYT. Total 143,987,512 bytes. The following raw files stay under the ignored `.cache/bodyparts3d/`. [Source README and CC BY 4.0 terms](https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/README_e.html).

| Source file | Bytes | SHA-256 |
|---|---:|---|
| [isa_BP3D_4.0_obj_99.zip](https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/isa_BP3D_4.0_obj_99.zip) | 142,717,267 | `ac7d9ab0b3d75b4c75445f0f39e3782f309bbb321d2191f449773107ae504793` |
| [isa_parts_list_e.txt](https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/isa_parts_list_e.txt) | 128,086 | `ab7796deedd49205e77f3609a1cb8c53e2bbee14ecb5c9a6ca05227469780513` |
| [isa_element_parts.txt](https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/isa_element_parts.txt) | 1,142,159 | `a3de74423f943b0d724ae8f59b3a817f87c423a544f8db98113b1980817cbeaf` |

- Rebuild — From the repository root, run `uv run --script scripts/build_skeleton.py` with the three files in the cache and Node 18+ / npm available. The script verifies their SHA-256 hashes, joins the English name list and element membership table, simplifies and rigs the meshes, and runs gltfpack 1.0.0. uv provisions isolated, version-pinned NumPy, SciPy, trimesh and fast-simplification via the script's metadata. npm retrieves the pinned compressor on first use or the script uses the existing local cache. Two builds produced the same GLB hash and triangle count.
- Verification — All 170 Python tests and 44 Node tests passed on this branch. Headless Chrome with WebGL2 loaded both models, tested all seven mode controls, identified a mesh by raycast, morphed and exaggerated the pose, changed views, kept a long label inside a 215 × 220 px viewer, disposed the renderer and downloaded a 600 × 900 PNG. The anatomical run checked exact highlight names and preservation of the mounted canvas dimensions during snapshot export. Both sources completed without console errors.
- Performance and environment — The anatomical demo became usable in 0.60–1.31 s on localhost. The procedural demo became usable in 0.64 s. A 90-frame animation sample averaged 60 fps with pulsing enabled on the host NVIDIA GeForce RTX 4060 via ANGLE/D3D11. Laptop integrated-GPU performance remains unmeasured. The test server ran the Task A FastAPI app on port 5173 using the original checkout’s existing CPU checkpoint and Python environment.
- Contract additions requested — None. Cadence, timing and other non-angle metrics have no unique skeletal pose. Their flags can still highlight bones. The corrected pose uses the numerical boundary supplied by each angular flag; inference of clinical joint targets is outside this viewer.
