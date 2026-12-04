# CueLab full-body MVP: development plan

**Goal.** Extend CueLab from a spine scan to a full-body movement check. It covers six sports plus everyday and kids posture. It shows which specific bone a movement stresses on a 3D skeleton, explains why with a cited source, and compares "keep this pattern" with "fix it" over one year. It then recommends safe exercises.

**Deadline.** ATOX × TAMAPUSC hackathon submission, **6 Dec 2026, 12:00 MYT**. Codex tasks should be merged by **6 Dec, 06:00** to leave time for integration, testing and the demo recording.

**Split.** The two heaviest builds go to Codex, one file each:
- [docs/codex/task-a-fullbody-bones.md](../codex/task-a-fullbody-bones.md): full-body 3D bone viewer.
- [docs/codex/task-b-live-session.md](../codex/task-b-live-session.md): live session engine (camera setup, reps, live cues, symmetry, fatigue, worst-rep replay).

Claude builds the rest: rule tables, norms, exercises, the Claude coach endpoint, the `/body/` screens and the wiring. The shared interface is [`spine_service/static/body/contract.js`](../../spine_service/static/body/contract.js), which is already committed.

---

## 1. Product decisions this plan rests on

1. **One pose model for every sport. No per-sport trained model.** MediaPipe Pose runs on the device. The per-sport knowledge lives in rule tables (drill → event → metric → threshold → bone → citation). No public dataset labels "this movement hurts this bone", so a trained per-sport injury model is not possible. The sport datasets are used to set thresholds and to test, not to train.
2. **Flags fire on repeated patterns, never on one frame.** MediaPipe's error is about ±8° (limits of agreement −8.76° to 7.42°). A rule needs, for example, 3 of 10 reps over threshold.
3. **The right camera view or no score.** Front view at hip height for knees, pelvis and shoulders. Side view for spine, neck, serve and running.
4. **The one-year outlook is population-level and directional.** It is two columns, "keep this pattern" and "fix it and build load gradually", built from published rates. It never says "you will develop X" and never forecasts a disease.
5. **Privacy.** Video never leaves the browser and is never stored. Only derived angles and flags go to the server and to Claude. Kids mode needs a parent-consent tick, and no child video is kept (Malaysia PDPA 2024 treats biometric data as sensitive).
6. **Wellness, not diagnosis.** A banner appears on every result. Red-flag answers (pain at rest, numbness, recent surgery, and similar) lead to "see a physio or doctor" before any exercise is shown.
7. **Exercises come from a hand-written table** of guideline paraphrases with a source per row. There is no bulk import from Physiopedia, ExerciseDB or ExRx.

## 2. MVP screens (route `/body/`)

| # | Screen | Features | Owner |
|---|---|---|---|
| 1 | Start | Mode picker (7 modes plus kids), **pain body map**, safety questions, **simple-words toggle**, privacy badge, age (kids norms) | Claude |
| 2 | Camera setup | Stand guide, view detection, distance and feet-in-frame check, 3-2-1 voice countdown | Codex B |
| 3 | Live session | Live cue ("knee in!"), rep counter, **symmetry meter**, **fatigue stop cue** | Codex B (engine) + Claude (rules → cues) |
| 4 | Worst-rep replay | Slow motion with skeleton overlay, freeze on the flagged frame, good-form outline | Codex B |
| 5 | 3D bone map | Full-body skeleton posed from the angles, flagged bones glow, tap a bone → card with **evidence button** → ask Claude | Codex A (viewer) + Claude (card, coach) |
| 6 | Now vs one year | Slider morphs the skeleton from the current pose to the corrected one, plus the two-column outlook | Codex A (morph) + Claude (text) |
| 7 | Exercises | Three per flag, each with its source, unsafe ones hidden by the safety answers | Claude |
| 8 | Share | **Before/after card** (two skeleton snapshots) and a one-page summary. Never includes video. | Claude |

Everyday posture and kids posture reuse the existing `/scan` protocol and SpinePose service for the spine. Their result screen shows the full skeleton, with the 55-part Hi3D spine detail still available.

## 3. Architecture

```
Browser (camera, MediaPipe Pose 33 + world landmarks, all on-device)
  └─ body/session.js  (Codex B)  frames → metrics → reps/events, symmetry, fatigue, replay buffer
       └─ body/rules.js (Claude)  rep/event metrics + data/rules.json → Flag[] → live cue text
            ├─ body/skeleton3d.js (Codex A)  Flag.bones → glow; metrics → SkeletonPose; morph now ↔ fixed
            └─ POST /coach (Claude, FastAPI) {mode, age band, flags, metrics summary, pain map, safety answers}
                  └─ Claude API (angles and flags only) → bone explanation, outlook, exercise picks (from table)
                     If there is no API key or the call fails: a template from data/outlook.json (the demo still works offline)
```

Contract: `spine_service/static/body/contract.js` defines `BONE_IDS`, `METRICS`, `DRILLS`, `MODES`, `LEVELS`, and the `Frame`, `Rep`, `Flag` and `SkeletonPose` typedefs. **You may add entries; never rename or remove one.**

### File ownership (no two workers edit the same file)

| Owner | Files |
|---|---|
| Codex A | `static/body/skeleton3d.js`, `static/body/skeleton-pose.js`, `static/body/skeleton.html`, `static/body/models/skeleton.glb`, `static/body/models/skeleton.manifest.json`, `scripts/build_skeleton.py` (plus helper scripts under `scripts/skeleton/`), `tests/js/skeleton.test.mjs`, `tests/test_skeleton_asset.py` |
| Codex B | `static/body/angles.js`, `static/body/session.js`, `static/body/drills.js`, `static/body/camera.js`, `static/body/replay.js`, `static/body/voice.js`, `static/body/live.html`, `tests/js/angles.test.mjs`, `tests/js/session.test.mjs`, `tests/js/fixtures/body/*` |
| Claude | `static/body/contract.js`, `static/body/index.html`, `static/body/app.js`, `static/body/body.css`, `static/body/rules.js`, `static/body/painmap.js`, `static/body/share.js`, `static/body/demo.js` (synthetic sessions for every mode), `static/body/bones2d.js` (2D fallback with the viewer API), `static/body/capture.js` (camera → Codex B engine wiring for the main app), `static/body/data/*.json`, `spine_service/coach.py`, route changes in `spine_service/app.py`, `tests/test_coach.py`, `tests/js/rules.test.mjs`, `tests/js/demo.test.mjs`, README and docs |

Codex never edits `contract.js`. If a Codex task needs a new constant, it writes it in its handoff note and Claude adds it.

## 4. Rule table design (Claude)

`static/body/data/rules.json` holds one row per rule:

```json
{
  "id": "badminton.lunge.knee_valgus",
  "mode": "badminton", "drill": "lunge", "event": "bottom", "side": "lead",
  "metric": "knee_valgus_{side}", "op": ">", "watch": 8, "check": 12,
  "min_count": 3, "of_last": 10,
  "bones": ["patella_{side}", "tibia_{side}", "femur_{side}"],
  "cue": "Knee in! Push it out over your toes.",
  "cue_simple": "Keep your knee over your toes.",
  "evidence": ["PMC5485309", "PMC7557696"],
  "outlook": "knee_valgus_landing"
}
```

`rules.js` exports `evaluateRep(rep, ctx) → Flag[]` (live, per rep) and `evaluateSession(reps, ctx) → Flag[]` (final, applies `min_count`). Thresholds come from the evidence table (section 7). They are conservative, and the docs mark each one "screening threshold, not a diagnostic cut-off".

First rules:

| Mode | Drill / event | Metric | Bones | Source |
|---|---|---|---|---|
| Badminton | lunge / bottom | `knee_valgus` lead leg | patella, tibia, femur | PMC5485309, PMC7557696 |
| Badminton | lunge / bottom | `ankle_roll` lead leg (low confidence → watch only) | fibula, foot | PMC5485309 |
| Tennis | serve / trophy | `trunk_ext` | L4, L5, sacrum | PMC2465278, PMC7688834 |
| Tennis | serve / trophy | `shoulder_elev` hitting arm far above norm | humerus, scapula | Frontiers 2024 serve norms |
| Basketball | jump_land / deepest | `knee_valgus` | patella, tibia, femur | PMC7557696, ISB 2005 |
| Basketball | jump_land / contact | low `knee_flex` (stiff landing) | tibia, patella | PMC4527442 (LESS) |
| Running | gait / strike | `overstride`, low `cadence` | tibia, patella | PMC3022995 |
| Swimming | overhead_reach / top | `shoulder_elev` L/R gap | humerus, scapula, clavicle | PubMed 18463295 |
| Pickleball | lunge / bottom | `knee_valgus` | patella, tibia | PMC5485309 (proxy) |
| Pickleball | balance / hold | `sway` | radius, femur (fall risk) | PubMed 39866953 |
| Posture / kids | hold_side | `cva`, `neck_fwd` | C5, C6, C7, skull | PMC3481087, PMC10897618 |
| Posture / kids | hold_front | `shoulder_tilt`, `pelvis_drop` | clavicle, pelvis | SpinalStatus regions |

## 5. Claude coach endpoint (Claude)

`POST /coach`. Request: `{mode, age_band, simple_words, flags: Flag[], symmetry, fatigue, pain_map: string[], safety: {...}, lang}`. No images and no raw landmarks.

Response (strict JSON schema, via structured output):
`{headline, bones: [{bone, why, evidence_ids}], outlook: {keep: [..], fix: [..], caveat}, exercises: [{id, sets, reps, why}], red_flag: bool, refer_text}`.

- Model `claude-opus-5-5`, adaptive thinking, effort `medium`, server-side `fallbacks: "default"`. The API key comes from the `ANTHROPIC_API_KEY` env var only and is never committed.
- The system prompt holds the rule, evidence, outlook and exercise tables, cached with `cache_control`. Exercises must be picked by `id` from the table; Claude cannot invent exercises.
- An offline fallback (template filling) is used whenever the key is missing or the call fails.
- Tests mock the client. One opt-in live test runs only with the env var set.

## 6. Timeline

| When (MYT) | Codex A | Codex B | Claude |
|---|---|---|---|
| 5 Dec evening | Procedural skeleton plus full API (fallback ready) | angles.js, drills, session engine, tests | rules.json, evidence.json, exercises.json, outlook.json, rules.js and tests |
| 5 Dec night | BodyParts3D → skeleton.glb, rig, labels, morph | camera guide, voice, replay, live.html | /coach and tests, /body/ screens 1, 7, 8, pain map |
| 6 Dec 06:00 | Merge | Merge | Integrate screens 2–6 |
| 6 Dec 06:00–10:00 | | | End-to-end runs on local clips and a live webcam, bug fixes, README, demo recording |
| 6 Dec 12:00 | | | **Submit** |

Fallbacks if time runs short: the procedural skeleton replaces the glb, and the fatigue detector is dropped from the demo. The screens still work.

## 7. Datasets, by task

Licence readings come from each source's own page. None has had legal review. "Unconfirmed" means the source states no licence, or the check didn't finish. Everything here is used **only** for thresholds, references and offline testing; none of it is bundled into the app, except BodyParts3D meshes (CC BY 4.0, with attribution).

### 7.1 Codex A: full-body 3D bones

| Dataset / asset | Use | Link | Licence | Status |
|---|---|---|---|---|
| **BodyParts3D** (per-bone meshes) | Main bone meshes → `skeleton.glb` | [README](https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/README_e.html) | CC BY 4.0 | Confirmed. Attribution required. |
| Z-Anatomy | Fallback meshes | [GitHub](https://github.com/Z-Anatomy/Models-of-human-anatomy) | CC BY-SA 4.0 | Confirmed. Share-alike, so avoid for the product. |
| AnatomyTool skeleton `.glb` | Fallback meshes | [anatomytool.org](https://anatomytool.org/node/63903) | CC BY-SA | Confirmed, share-alike |
| Hi3D spine (`scan/models/spine-parts.glb`) | Detailed spine view, already in the repo | n/a | Generated in the user's Hi3D account | In use |
| SKEL / BSM, BioAmass | Reference for joint centres and bone kinematics only | [SKEL licence](https://skel.is.tue.mpg.de/license.html) | Non-commercial | Reference only, never bundled |
| Meta MHR | Future commercial 3D rig | [GitHub](https://github.com/facebookresearch/MHR) | Apache-2.0 | Future |

### 7.2 Codex B: live session engine (angles, reps, view, replay)

| Dataset | Use | Link | Licence | Status |
|---|---|---|---|---|
| Own test clips `scan/local/test*.mp4` | End-to-end replay tests | local only, git-ignored | User's own | Never pushed or shown publicly |
| REHAB24-6 | Rep counting on real RGB video (6 exercises, 1,072 reps, correctness labels) | [Zenodo 13305826](https://zenodo.org/records/13305826) | Unconfirmed | Offline test only |
| UI-PRMD | Rep segmentation reference (10 movements × 10 reps, correct/incorrect) | [UI-PRMD](https://webpages.uidaho.edu/ui-prmd/) | PDDL (public domain) | Confirmed |
| IntelliRehabDS | Rep segmentation, real patients (PERKESO Melaka, Malaysia) | [Zenodo 4610859](https://zenodo.org/records/4610859) | CC BY 4.0 | Confirmed |
| OpenCap lab set | Jump-landing reference (drop vertical jump video + mocap + force plates) | [SimTK](https://simtk.org/projects/opencap) | Unconfirmed | Offline test only |
| THETIS | Serve phase reference (12 tennis shot types, RGB-D) | [CVF paper](https://openaccess.thecvf.com/content_cvpr_workshops_2013/W08/papers/Gourgari_THETIS_Three_Dimensional_2013_CVPR_paper.pdf) | Unconfirmed | Offline test only |
| Tennis Player Actions | Phone-view tennis frames, 18 keypoints | [PMC11282921](https://pmc.ncbi.nlm.nih.gov/articles/PMC11282921/) | Article CC BY 4.0 | Data licence unconfirmed |
| AthleticsPose | Running and sprint test clips (8-view video) | [GitHub](https://github.com/SZucchini/AthleticsPose) | Unconfirmed | Offline test only |
| MultiPosture | View and sitting-posture checks in MediaPipe keypoint space | [Zenodo 14230872](https://zenodo.org/records/14230872) | Unconfirmed | Offline test only |
| Fit3D | Rep counting on 37+ exercises | [fit3d.imar.ro](https://fit3d.imar.ro/) | Unknown (likely research) | Optional |
| Synthetic fixtures (generated in tests) | Unit tests for angle signs, reps, symmetry and fatigue | `tests/js/fixtures/body/` | Ours | Main test source |

### 7.3 Claude: sport rules and thresholds

| Sport | Dataset / source | Use | Link | Licence | Status |
|---|---|---|---|---|---|
| Tennis | Tennis Serve Analysis Dataset (5,966 serves, 8 joint angles) | Serve reference ranges ("typical serve" percentiles) | [GitHub](https://github.com/jasnwag/tennis_serve_dataset) | CC BY 4.0 | Confirmed |
| Tennis | CalTennis | Validation only | [HF](https://huggingface.co/datasets/demalenk/caltennis) | CC BY-NC 4.0 | Demo and validation only |
| Tennis | Tennis-MoCap (17 players, BVH) | Reference kinematics | [MDPI](https://doi.org/10.3390/s26165081) | Unconfirmed | Pending |
| Badminton | BadmintonGRF (lunge impacts, force plates) | Lunge loading context | [arXiv 2605.01876](https://arxiv.org/abs/2605.01876) | Tier 1 CC BY-NC | Reference only |
| Badminton | MultiSenseBadminton (7,763 swings, skill level) | Skill-level context | [Sci Data](https://www.nature.com/articles/s41597-024-03144-z.pdf) | Unconfirmed | Pending |
| Badminton | ShuttleSet, VideoBadminton | Stroke and action context | [arXiv 2306.04948](https://arxiv.org/abs/2306.04948), [arXiv 2403.12385](https://arxiv.org/html/2403.12385v2) | Code MIT / unknown | Reference only |
| Basketball / jumps | OpenCap lab set, OpenLESS logic | Landing thresholds (valgus, stiff landing) | [SimTK](https://simtk.org/projects/opencap), [UCL](https://discovery.ucl.ac.uk/id/eprint/10210681/) | Unconfirmed / code open | Pending |
| Running | Running Injury Clinic Kinematic Dataset (1,798 runners) | Cadence and knee ranges by injury group | [Figshare](https://figshare.com/articles/dataset/Running_Injury_Clinic_Kinematic_Dataset/24255795) | Unconfirmed | Pending |
| Running | Fukuchi 2017 | Gait reference ranges | [PMC5426356](https://pmc.ncbi.nlm.nih.gov/articles/PMC5426356) | Unverified | Pending |
| Track and field | AthletePose3D | Validation | [GitHub](https://github.com/calvinyeungck/AthletePose3D) | Non-commercial | Reference only |
| Swimming | SwimXYZ (synthetic, 4 strokes) | Future in-pool video upload | [Zenodo 8399376](https://zenodo.org/record/8399376) | CC BY 4.0 | Confirmed, post-MVP |
| Pickleball | No dataset exists (Roboflow set has 6 images) | Self-collect after the hackathon | n/a | n/a | Gap |
| Joint load (future) | AddBiomechanics (273 subjects, joint torques) | Future relative load index | [Download](https://addbiomechanics.org/download_data.html) | CC BY 4.0 | Confirmed, post-MVP |

Evidence papers for thresholds and bone mapping (cited per rule in `evidence.json`): ISB 2005 valgus abstract, PMC7557696, PMC4284005, PMC3022995, PubMed 18463295, HAL Rennes waiter's serve, Frontiers 2024 serve norms, PMC2465278, PMC5485309, PubMed 39866953, PMC8805110 (2D valgus reliability), Janisch 2026 (MediaPipe error).

### 7.4 Claude: everyday and kids posture norms

| Dataset / norm | Use | Link | Licence | Status |
|---|---|---|---|---|
| Dindorf stereophotogrammetry (1,149 people, ages 10–69) | Age-band thresholds for kyphosis and lordosis | [Mendeley 5tv354mhs3](https://data.mendeley.com/datasets/5tv354mhs3) | CC BY 4.0 | Confirmed |
| Child CVA norms (125 children, ages 8–14) | Kids forward-head threshold | [Mendeley wp8rnmg375](https://data.mendeley.com/datasets/wp8rnmg375) | Unconfirmed | Pending |
| FHP with/without neck pain | Adult CVA threshold | [Zenodo 17550555](https://zenodo.org/doi/10.5281/zenodo.17550555) | Unconfirmed | Pending |
| CVA norms (adult mean 48.76°, falls about 1.6° per decade; under about 48–50° = FHP at ages 11–14) | Thresholds | [PMC10897618](https://rcastoragev2.blob.core.windows.net/2af1d2662345bac4581e6c35871ed03d/main.PMC10897618.pdf), [PMC3481087](https://pmc.ncbi.nlm.nih.gov/articles/PMC3481087) | Paper values | Cited |
| Heath & Staheli (knock-knee up to 12° normal at 2–11) | Kids knee norms, so parents aren't alarmed | [PubMed 8459023](https://pubmed.ncbi.nlm.nih.gov/8459023/) | Paper values | Cited |
| Giglio & Volpon (kyphosis 25°→38°, lordosis 22°→32° from age 7 to 19) | Kids spine norms | [PubMed 19308494](https://pubmed.ncbi.nlm.nih.gov/19308494/) | Paper values | Cited |
| Scoliosis1K, AASCE, Fraiwan X-rays | Context only (not webcam) | see report | Restricted / research / CC BY 4.0 | Not used |

### 7.5 Claude: exercises and the one-year outlook

| Source | Use | Link | Licence | Status |
|---|---|---|---|---|
| JOSPT/APTA patellofemoral pain guideline | Knee exercise rows (hip and knee strengthening) | [PubMed 31475628](https://www.pubmed.gov/31475628/) | Paraphrase and cite | Cited |
| NICE NG59 low back pain | Back rows (exercise and yoga; no belts) | [NICE](https://www.nice.org.uk/guidance/ng59/chapter/Recommendations) | Paraphrase and cite | Cited |
| JOSPT 2017 neck pain | Neck rows (chin tuck and related) | [Duke](https://scholars.duke.edu/publication/1266147) | Paraphrase and cite | Cited |
| WHO 2020 activity guidelines (kids 60 min/day, bone loading 3 days a week) | Kids rows | [BJSM](https://bjsm.bmj.com/content/54/24/1451) | Paraphrase and cite | Cited |
| Cochrane yoga for back pain; yoga safety meta-analysis | Yoga rows and contraindications | [PubMed 36398843](https://pubmed.ncbi.nlm.nih.gov/36398843/), [PubMed 26116216](https://pubmed.ncbi.nlm.nih.gov/26116216/), [PMC3797727](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC3797727/) | Paraphrase and cite | Cited |
| wger exercise data | Exercise names and descriptions | [wger](https://raw.githubusercontent.com/wger-project/wger/master/README.md) | CC, set per exercise | Attribute each row |
| free-exercise-db (~800 exercises) | Exercise names and descriptions | [README](https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/README.md) | Public domain (per README) | Confirmed |
| ExerciseDB, ExRx, Physiopedia bulk | **Not used** | n/a | Proprietary or no AI bulk use | Excluded |
| Injury rates for the outlook (running 17.8 vs 7.7 per 1,000 h; badminton 1–4 per 1,000 h; swimmers' shoulder pain 40–91%; elite teen tennis lumbar MRI 64%; pickleball ED visits +91%; bone stress layoff 5–20 weeks) | `outlook.json` text | [PubMed 25951917](https://pubmed.ncbi.nlm.nih.gov/25951917/), [PMC11781153](https://pmc.ncbi.nlm.nih.gov/articles/PMC11781153/), [PMC3435931](https://pmc.ncbi.nlm.nih.gov/articles/PMC3435931), [PMC7688834](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC7688834/), [PubMed 40297091](https://pubmed.ncbi.nlm.nih.gov/40297091/), [Sports Med 2024](https://link.springer.com/article/10.1007/s40279-024-02051-y) | Paper values | Cited |
| Why there is no individual prediction | Caveat text | [PubMed 27095747](https://pubmed.ncbi.nlm.nih.gov/27095747/) | Paper | Cited |
| Exercise form checking (post-MVP) | UI-PRMD, IntelliRehabDS, KIMORE, REHAB24-6, 3DYoga90 | see 7.2 / report | PDDL / CC BY 4.0 / unknown / unknown / CC BY-NC-SA | Post-MVP |

### 7.6 Licences still to confirm before any commercial use

AthleticsPose, THETIS, Tennis-MoCap, KIMORE, REHAB24-6, MultiPosture, the OpenCap SimTK data, the Running Injury Clinic Figshare record, MultiSenseBadminton, VideoBadminton, Fit3D, the child CVA and FHP Zenodo/Mendeley sets, and Fukuchi 2017. The hackathon build uses none of these as bundled data. SpinePose (CC BY-NC, no commercial licence offered by DFKI) stays demo-only.

## 8. Testing

- `node --test tests/js/*.test.mjs`: contract, angles, session, rules and skeleton pure helpers.
- `.venv/Scripts/python.exe -m pytest -q`: the service, `/coach` (mocked Claude), the asset check.
- End to end: `/body/live.html?video=/scan/local/test3.mp4` (local clip, never pushed), then a live webcam run of each mode.
- Manual demo script: badminton lunge → live cue → replay → glowing kneecap → tap → ask Claude → slider → exercises → share card.

## 9. Disclosure (hackathon rules)

The README lists the AI tools used during the event (Claude Code, OpenAI Codex, Claude API at runtime) and all datasets and models with licences. It separates work done before the event from work done during it and states the non-diagnostic positioning and the privacy design.
