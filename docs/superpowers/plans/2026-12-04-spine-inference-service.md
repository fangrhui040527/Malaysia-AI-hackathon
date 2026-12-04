# CueLab Spine Inference Service Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the local inference service that turns a webcam person crop into a `SpinalStatus` JSON per frame (angles, status, bone rotations), served over a localhost WebSocket, plus recorded test streams for the UI team.

**Architecture:** Pretrained SpinePose (ONNX on CUDA) gives 2D keypoints. Pure-Python geometry turns keypoints into region angles, a thresholds config turns angles into `normal/watch/check/unknown`, and a bone module turns the spine chain into per-vertebra rotations for three.js. A FastAPI app wraps this in `/ws/infer` (live loop) and `/summary` (median across a scan). All logic is unit-tested with synthetic keypoints, so only `estimator.py` touches the real model.

**Tech Stack:** Python 3.11 (via uv), FastAPI, uvicorn, pydantic v2, numpy, opencv-python, `spinepose` (pip), onnxruntime-gpu, pytest, httpx.

**Spec:** `docs/design/cuelab-spine-design.pdf` (CueLab Spine Module — System Design Document, 3 Dec 2026). Read sections "Data flow", "Interface contract: SpinalStatus", "Testing and acceptance criteria".

## Global Constraints

- Contract is `schema_version: "1.0"`. After freeze: **only add fields, never rename**.
- `status` is one of `normal`, `watch`, `check`, `unknown`. `unknown` whenever the quality gate failed.
- Thresholds live in **one config file** (`config/thresholds.json`), owned by Allen.
- `bones` = rotation in **degrees (x, y, z)** keyed by bone name.
- All vision inference on the laptop GPU (RTX 4060). Nothing in this service calls the internet.
- Live loop target: **15+ updates a second**.
- No diagnosis wording, no Cobb angles, no condition names anywhere in output.
- Transport: WebSocket on localhost for live loop.

## Scope decisions (deviations from the design doc — tell the team, update ADRs)

1. **SpinePose pretrained only.** DINOv3 fine-tune is out of this plan (ADR-3 becomes "SpinePose; DINOv3 if time"). Model info reports `spinepose-medium` / `pretrained`.
2. **No gait model.** Walking step only reports shoulder and pelvis level from the same keypoints.
3. **No knees region.** Phase 1 skeleton scope excludes legs.
4. **Step names are defined here** (the doc only shows `side_stance`): `front_stance`, `side_stance`, `back_stance`, `forward_bend`, `shoulder_abduction`, `walking`, plus `summary` for the end-of-scan median (additive).
5. **`/summary` endpoint here** computes the median SpinalStatus; Zixuan's snapshot backend calls it instead of re-implementing it.

## Schedule

| When | Tasks | Output |
|---|---|---|
| Thu 4 Dec, afternoon | 0, 1, 2, 3 | Env on GPU, keypoint map known, contract + geometry tested |
| Thu 4 Dec, evening | 4, 5, 6, 7 | Full pipeline tested with fake keypoints |
| Thu 4 Dec, late | 8 | Live debug + **recorded fixtures sent to Manning tonight** |
| Fri 5 Dec, morning | 9, 10, 11 | WebSocket service, summary endpoint, FPS benchmark |
| Fri 5 Dec, afternoon | 12, 13 | Calibrated thresholds, repeatability log, UI integration, team notes |

If a task blows its time box by 2x, cut: Task 6 girdle bones → Task 10 → smoothing in Task 7. Never cut Task 8 (fixtures unblock the UI team).

## File Structure

All code lives in a new repo folder `cuelab-spine/` inside the hackathon folder.

```
cuelab-spine/
  pyproject.toml
  config/thresholds.json          # status thresholds (single source)
  contract/spinal_status.schema.json   # generated JSON Schema for UI/backend
  spine_service/
    __init__.py
    contract.py      # pydantic models = the SpinalStatus contract
    geometry.py      # pure 2D math, no model knowledge
    keypoints.py     # SpinePose index map -> NamedKeypoints
    angles.py        # step + keypoints -> region angles, region confidence
    status.py        # thresholds, classify, quality gate
    bones.py         # spine chain -> per-vertebra rotations
    smoother.py      # EMA to kill jitter
    estimator.py     # ONLY file that imports spinepose
    pipeline.py      # glue: image -> SpinalStatus
    summary.py       # median across frames -> step "summary"
    app.py           # FastAPI: /health, /ws/infer, /summary
  scripts/
    discover_keypoints.py  export_schema.py  live_debug.py
    record_stream.py  validate_stream.py  bench.py  calibrate.py
  tests/
    __init__.py  helpers.py  test_*.py
  fixtures/        # recorded *.jsonl streams for UI team
  docs/testing.md  docs/contract-notes.md
```

---

### Task 0: Project setup

**Files:**
- Create: `cuelab-spine/pyproject.toml`, `cuelab-spine/.gitignore`, `cuelab-spine/spine_service/__init__.py`, `cuelab-spine/tests/__init__.py`

**Interfaces:**
- Produces: a uv project where `uv run pytest` works from `cuelab-spine/`.

Machine has Python 3.14 as default. onnxruntime-gpu may have no 3.14 wheels, so pin 3.11 via uv.

- [ ] **Step 1: Install uv if missing**

Run: `uv --version` — if not found: `python -m pip install uv`

- [ ] **Step 2: Create folder, git, pyproject**

```bash
mkdir cuelab-spine && cd cuelab-spine && git init
mkdir spine_service tests scripts config contract fixtures docs
```

`pyproject.toml`:
```toml
[project]
name = "cuelab-spine"
version = "0.1.0"
requires-python = ">=3.11,<3.13"
dependencies = [
  "fastapi>=0.115",
  "uvicorn[standard]>=0.30",
  "pydantic>=2.7",
  "numpy>=1.26",
  "opencv-python>=4.9",
  "spinepose",
]

[dependency-groups]
dev = ["pytest>=8", "httpx>=0.27"]

[tool.uv]
package = false

[tool.pytest.ini_options]
testpaths = ["tests"]
pythonpath = ["."]
```

`.gitignore`:
```
.venv/
__pycache__/
*.pyc
fixtures/*.jpg
debug_*.png
```

Create empty `spine_service/__init__.py` and `tests/__init__.py`.

- [ ] **Step 3: Sync with Python 3.11**

Run: `uv python install 3.11 && uv sync --python 3.11`
Expected: `.venv` created, all deps installed.

- [ ] **Step 4: Smoke test**

Run: `uv run pytest`
Expected: `no tests ran` (exit code 5 is fine).

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "chore: scaffold cuelab-spine project"
```

---

### Task 1: SpinePose on GPU + keypoint discovery (RISK SPIKE — do first)

**Files:**
- Create: `spine_service/estimator.py`, `scripts/discover_keypoints.py`

**Interfaces:**
- Produces: `SpinePoseRunner(device: str = "cuda")`, callable `runner(image_bgr: np.ndarray) -> tuple[np.ndarray, np.ndarray] | None` returning `(kpts[N,2] float, scores[N] float)` for the single most confident person, or `None` if no person.
- Produces (written down, used in Task 4): `NUM_KEYPOINTS`, and the ordered spine index list top (neck base) → bottom (sacrum).

Time box: 1.5 h. If GPU will not work in 1.5 h, continue on `device="cpu"` and come back in Task 11.

- [ ] **Step 1: Check GPU provider**

Run: `uv run python -c "import onnxruntime as ort; print(ort.__version__, ort.get_available_providers())"`
Expected: list contains `CUDAExecutionProvider`.

If it only shows `CPUExecutionProvider`:
```bash
uv pip uninstall onnxruntime onnxruntime-gpu
uv pip install "onnxruntime-gpu[cuda,cudnn]"
```
Re-run the check. If the `[cuda,cudnn]` extra is not available for this version, install `onnxruntime-gpu` plain and install CUDA 12.x + cuDNN 9.x system-wide (match the versions listed on the onnxruntime "CUDA Execution Provider" requirements page), then re-check.

- [ ] **Step 2: Read the SpinePose README API**

Run: `uv run python -c "import spinepose, os; print(os.path.dirname(spinepose.__file__))"` then open that folder's `__init__.py` / README on the SpinePose GitHub page. Confirm the constructor name and call form. Expected form:
```python
from spinepose import SpinePoseEstimator
est = SpinePoseEstimator(device="cuda")
keypoints, scores = est(image_bgr)
```
Also search the package source for a keypoint-name list (grep for `spine` / `keypoint_names`). If one exists, record it — it answers Step 5 directly.

- [ ] **Step 3: Write the estimator wrapper**

`spine_service/estimator.py` (if Step 2 showed a different call form, change only the two marked lines):
```python
"""Only module that imports spinepose. Everything else works on numpy arrays."""
import numpy as np


class SpinePoseRunner:
    def __init__(self, device: str = "cuda"):
        from spinepose import SpinePoseEstimator  # marked: constructor

        self._est = SpinePoseEstimator(device=device)

    def __call__(self, image_bgr: np.ndarray) -> tuple[np.ndarray, np.ndarray] | None:
        kpts, scores = self._est(image_bgr)  # marked: call form
        kpts = np.asarray(kpts, dtype=np.float32)
        scores = np.asarray(scores, dtype=np.float32)
        if kpts.size == 0:
            return None
        if kpts.ndim == 2:  # single person returned without batch dim
            kpts, scores = kpts[None], scores[None]
        best = int(np.argmax(scores.mean(axis=1)))
        return kpts[best], scores[best]
```

- [ ] **Step 4: Write discovery script**

`scripts/discover_keypoints.py`:
```python
"""Usage:
  uv run python scripts/discover_keypoints.py webcam debug_side.png
  uv run python scripts/discover_keypoints.py photo.jpg debug_side.png
Prints every keypoint index, xy, score and saves an image with index labels."""
import sys
import time

import cv2

from spine_service.estimator import SpinePoseRunner


def grab_webcam_frame():
    cap = cv2.VideoCapture(0)
    for i in range(3, 0, -1):
        print(f"capturing in {i}... stand SIDE-ON to the camera, full body in frame")
        time.sleep(1)
    ok, frame = cap.read()
    cap.release()
    if not ok:
        sys.exit("webcam read failed")
    return frame


def main():
    src, out = sys.argv[1], sys.argv[2]
    img = grab_webcam_frame() if src == "webcam" else cv2.imread(src)
    res = SpinePoseRunner()(img)
    if res is None:
        sys.exit("no person found")
    kpts, scores = res
    print("NUM_KEYPOINTS =", len(kpts))
    for i, ((x, y), s) in enumerate(zip(kpts, scores)):
        print(f"{i:2d}  x={x:7.1f}  y={y:7.1f}  score={s:.2f}")
        cv2.circle(img, (int(x), int(y)), 4, (0, 255, 0), -1)
        cv2.putText(img, str(i), (int(x) + 5, int(y) - 5), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (0, 0, 255), 1)
    cv2.imwrite(out, img)
    print("saved", out)


if __name__ == "__main__":
    main()
```

- [ ] **Step 5: Run it and record the map**

Run: `uv run python scripts/discover_keypoints.py webcam debug_side.png`
Expected: prints `NUM_KEYPOINTS = 37` (or similar) and saves the image.

Open `debug_side.png`. Confirm indices 0–16 are COCO order (0 nose, 3/4 ears, 5/6 shoulders, 11/12 hips, 13/14 knees, 15/16 ankles). Then write down **the indices that lie on the back/spine, ordered from neck base (around C7) down to the sacrum**. Exclude head points. Need at least 5. Save the numbers in a comment at the top of `estimator.py` for Task 4.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat: SpinePose GPU runner and keypoint discovery script"
```

---

### Task 2: SpinalStatus contract

**Files:**
- Create: `spine_service/contract.py`, `scripts/export_schema.py`, `tests/test_contract.py`
- Generate: `contract/spinal_status.schema.json`

**Interfaces:**
- Produces: `Step`, `RegionId`, `Status` (Literal types), `REGION_IDS: tuple[RegionId, ...]`, `MEASURE_STEPS: tuple[Step, ...]` (the six protocol steps), pydantic models `Quality(ok, confidence, issues)`, `ModelInfo(name, version)`, `Region(id, angles, status, confidence)`, `SpinalStatus(schema_version, session_id, step, timestamp_ms, quality, model, regions, bones)`.

- [ ] **Step 1: Write the failing test**

`tests/test_contract.py`:
```python
import pytest
from pydantic import ValidationError

from spine_service.contract import REGION_IDS, MEASURE_STEPS, SpinalStatus

DOC_EXAMPLE = {
    "schema_version": "1.0",
    "session_id": "demo-persona-01",
    "step": "side_stance",
    "timestamp_ms": 1764748800000,
    "quality": {"ok": True, "confidence": 0.86, "issues": []},
    "model": {"name": "dinov3-vits16plus-spine", "version": "phaseB-0412"},
    "regions": [
        {"id": "neck", "angles": {"forward_deg": 14.2}, "status": "watch", "confidence": 0.81},
        {"id": "upper_back", "angles": {"kyphosis_deg": 41.0, "lateral_deg": 1.8}, "status": "normal", "confidence": 0.78},
        {"id": "lower_back", "angles": {"lordosis_deg": 38.5, "lateral_deg": 2.1}, "status": "normal", "confidence": 0.74},
        {"id": "pelvis", "angles": {"tilt_deg": 9.0, "obliquity_deg": 1.2}, "status": "normal", "confidence": 0.83},
        {"id": "shoulders", "angles": {"height_diff_deg": 3.4}, "status": "watch", "confidence": 0.88},
    ],
    "bones": {"T1": [0.0, 1.2, 0.3], "T2": [0.0, 1.5, 0.3]},
}


def test_design_doc_example_parses():
    s = SpinalStatus.model_validate(DOC_EXAMPLE)
    assert s.regions[0].status == "watch"
    assert s.bones["T1"] == (0.0, 1.2, 0.3)


def test_round_trip_json():
    s = SpinalStatus.model_validate(DOC_EXAMPLE)
    assert SpinalStatus.model_validate_json(s.model_dump_json()) == s


def test_rejects_unknown_status():
    bad = {**DOC_EXAMPLE, "regions": [{**DOC_EXAMPLE["regions"][0], "status": "bad"}]}
    with pytest.raises(ValidationError):
        SpinalStatus.model_validate(bad)


def test_rejects_wrong_schema_version():
    with pytest.raises(ValidationError):
        SpinalStatus.model_validate({**DOC_EXAMPLE, "schema_version": "2.0"})


def test_constants():
    assert REGION_IDS == ("neck", "upper_back", "lower_back", "pelvis", "shoulders")
    assert len(MEASURE_STEPS) == 6 and "summary" not in MEASURE_STEPS
```

- [ ] **Step 2: Run test to verify it fails**

Run: `uv run pytest tests/test_contract.py -v`
Expected: FAIL, `ModuleNotFoundError: spine_service.contract`.

- [ ] **Step 3: Implement**

`spine_service/contract.py`:
```python
"""SpinalStatus contract v1.0. After freeze: add fields only, never rename."""
from typing import Literal

from pydantic import BaseModel, Field

Step = Literal[
    "front_stance", "side_stance", "back_stance",
    "forward_bend", "shoulder_abduction", "walking",
    "summary",
]
MEASURE_STEPS: tuple[Step, ...] = (
    "front_stance", "side_stance", "back_stance",
    "forward_bend", "shoulder_abduction", "walking",
)
RegionId = Literal["neck", "upper_back", "lower_back", "pelvis", "shoulders"]
REGION_IDS: tuple[RegionId, ...] = ("neck", "upper_back", "lower_back", "pelvis", "shoulders")
Status = Literal["normal", "watch", "check", "unknown"]


class Quality(BaseModel):
    ok: bool
    confidence: float = Field(ge=0.0, le=1.0)
    issues: list[str] = Field(default_factory=list)


class ModelInfo(BaseModel):
    name: str
    version: str


class Region(BaseModel):
    id: RegionId
    angles: dict[str, float]
    status: Status
    confidence: float = Field(ge=0.0, le=1.0)


class SpinalStatus(BaseModel):
    schema_version: Literal["1.0"] = "1.0"
    session_id: str
    step: Step
    timestamp_ms: int
    quality: Quality
    model: ModelInfo
    regions: list[Region]
    bones: dict[str, tuple[float, float, float]]
```

- [ ] **Step 4: Run test to verify it passes**

Run: `uv run pytest tests/test_contract.py -v`
Expected: 5 PASS.

- [ ] **Step 5: Export JSON Schema for the UI/backend teams**

`scripts/export_schema.py`:
```python
import json
from pathlib import Path

from spine_service.contract import SpinalStatus

out = Path("contract/spinal_status.schema.json")
out.write_text(json.dumps(SpinalStatus.model_json_schema(), indent=2))
print("wrote", out)
```
Run: `uv run python scripts/export_schema.py`
Expected: `wrote contract/spinal_status.schema.json`.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat: SpinalStatus v1.0 contract and JSON schema export"
```

---

### Task 3: Geometry primitives

**Files:**
- Create: `spine_service/geometry.py`, `tests/test_geometry.py`

**Interfaces:**
- Produces (all image coords: x right, y down; all degrees):
  - `Point = tuple[float, float]`
  - `angle_from_vertical(top: Point, bottom: Point) -> float` — signed; + means top leans toward +x.
  - `angle_from_horizontal(a: Point, b: Point) -> float` — unsigned, 0..90.
  - `signed_level_deg(a: Point, b: Point) -> float` — + means the point further right in the image is higher.
  - `bend_deg(chain: list[Point]) -> float` — unsigned angle between first and last segment; needs ≥3 points.
  - `resample_chain(chain: list[Point], n: int) -> list[Point]` — n points evenly spaced by arc length.

- [ ] **Step 1: Write the failing test**

`tests/test_geometry.py`:
```python
import pytest

from spine_service.geometry import (
    angle_from_horizontal, angle_from_vertical, bend_deg, resample_chain, signed_level_deg,
)


def test_vertical_zero_when_top_straight_above():
    assert angle_from_vertical((0, 0), (0, 10)) == pytest.approx(0)


def test_vertical_signed_45():
    assert angle_from_vertical((10, 0), (0, 10)) == pytest.approx(45)
    assert angle_from_vertical((-10, 0), (0, 10)) == pytest.approx(-45)


def test_horizontal_unsigned():
    assert angle_from_horizontal((0, 0), (10, 0)) == pytest.approx(0)
    assert angle_from_horizontal((0, 0), (10, 10)) == pytest.approx(45)
    assert angle_from_horizontal((10, 10), (0, 0)) == pytest.approx(45)
    assert angle_from_horizontal((0, 0), (10, -10)) == pytest.approx(45)


def test_signed_level():
    assert signed_level_deg((0, 10), (10, 0)) == pytest.approx(45)   # right point higher
    assert signed_level_deg((10, 0), (0, 10)) == pytest.approx(45)   # order-independent
    assert signed_level_deg((0, 0), (10, 10)) == pytest.approx(-45)


def test_bend_straight_is_zero():
    assert bend_deg([(0, 0), (0, 5), (0, 10)]) == pytest.approx(0, abs=1e-6)


def test_bend_right_angle():
    assert bend_deg([(0, 0), (0, 10), (10, 10)]) == pytest.approx(90)


def test_bend_needs_three_points():
    with pytest.raises(ValueError):
        bend_deg([(0, 0), (0, 1)])


def test_resample_even_spacing():
    pts = resample_chain([(0, 0), (0, 10)], 3)
    assert pts == [pytest.approx((0, 0)), pytest.approx((0, 5)), pytest.approx((0, 10))]


def test_resample_degenerate_raises():
    with pytest.raises(ValueError):
        resample_chain([(1, 1), (1, 1)], 5)
```

- [ ] **Step 2: Run test to verify it fails**

Run: `uv run pytest tests/test_geometry.py -v`
Expected: FAIL, `ModuleNotFoundError`.

- [ ] **Step 3: Implement**

`spine_service/geometry.py`:
```python
"""Pure 2D geometry in image coordinates (x right, y down). Degrees everywhere."""
import math

import numpy as np

Point = tuple[float, float]


def angle_from_vertical(top: Point, bottom: Point) -> float:
    dx = top[0] - bottom[0]
    dy = bottom[1] - top[1]  # flip y so "up" is positive
    return math.degrees(math.atan2(dx, dy))


def angle_from_horizontal(a: Point, b: Point) -> float:
    return math.degrees(math.atan2(abs(b[1] - a[1]), abs(b[0] - a[0])))


def signed_level_deg(a: Point, b: Point) -> float:
    left, right = (a, b) if a[0] <= b[0] else (b, a)
    return math.degrees(math.atan2(left[1] - right[1], right[0] - left[0]))


def bend_deg(chain: list[Point]) -> float:
    if len(chain) < 3:
        raise ValueError("bend_deg needs at least 3 points")
    v1 = np.subtract(chain[1], chain[0])
    v2 = np.subtract(chain[-1], chain[-2])
    denom = np.linalg.norm(v1) * np.linalg.norm(v2)
    if denom == 0:
        raise ValueError("zero-length segment")
    cos = float(np.clip(np.dot(v1, v2) / denom, -1.0, 1.0))
    return math.degrees(math.acos(cos))


def resample_chain(chain: list[Point], n: int) -> list[Point]:
    pts = np.asarray(chain, dtype=float)
    seg = np.linalg.norm(np.diff(pts, axis=0), axis=1)
    cum = np.concatenate([[0.0], np.cumsum(seg)])
    if cum[-1] == 0:
        raise ValueError("degenerate chain")
    t = np.linspace(0.0, cum[-1], n)
    xs = np.interp(t, cum, pts[:, 0])
    ys = np.interp(t, cum, pts[:, 1])
    return [(float(x), float(y)) for x, y in zip(xs, ys)]
```

- [ ] **Step 4: Run test to verify it passes**

Run: `uv run pytest tests/test_geometry.py -v`
Expected: 9 PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: 2D geometry primitives for spine angles"
```

---

### Task 4: Keypoint map + region angles

**Files:**
- Create: `spine_service/keypoints.py`, `spine_service/angles.py`, `tests/helpers.py`, `tests/test_keypoints.py`, `tests/test_angles.py`

**Interfaces:**
- Consumes: `Point`, `angle_from_vertical`, `angle_from_horizontal`, `bend_deg` (Task 3); `REGION_IDS`, `Step`, `RegionId` (Task 2); spine indices from Task 1 Step 5.
- Produces:
  - `keypoints.NUM_KEYPOINTS: int`, `BODY_INDEX: dict[str, int]`, `SPINE_CHAIN: list[int]`
  - `NamedKeypoints(points: dict[str, Point], scores: dict[str, float], spine: list[Point], spine_scores: list[float])` (frozen dataclass)
  - `to_named(kpts: np.ndarray, scores: np.ndarray) -> NamedKeypoints`
  - `pick_side(kp: NamedKeypoints, base: str) -> Point` — returns `base_l` or `base_r`, whichever scored higher.
  - `angles.MIN_SPINE_POINTS = 5`
  - `angles.compute_angles(kp: NamedKeypoints, step: Step) -> dict[RegionId, dict[str, float]]` — every region key present; unmeasured regions map to `{}`.
  - `angles.region_confidence(kp: NamedKeypoints, region: RegionId) -> float`
  - `tests/helpers.py`: `make_raw(points, spine, score=0.9)`, `straight_spine(top, bottom)`, `upright_body()`

Metric definitions (screening proxies, not clinical angles):

| Region | Metric | Steps | Formula |
|---|---|---|---|
| neck | `forward_deg` | side_stance | `abs(angle_from_vertical(ear, spine[0]))` |
| upper_back | `kyphosis_deg` | side_stance | `bend_deg(upper half of spine)` |
| lower_back | `lordosis_deg` | side_stance | `bend_deg(lower half of spine)` |
| pelvis | `tilt_deg` | side_stance | `abs(angle_from_vertical(spine[-2], spine[-1]))` |
| upper_back | `lateral_deg` | front_stance, back_stance | `bend_deg(upper half)` |
| lower_back | `lateral_deg` | front_stance, back_stance | `bend_deg(lower half)` |
| shoulders | `height_diff_deg` | front, back, forward_bend, shoulder_abduction, walking | `angle_from_horizontal(shoulder_l, shoulder_r)` |
| pelvis | `obliquity_deg` | front, back, walking | `angle_from_horizontal(hip_l, hip_r)` |

Halves: `mid = len(spine) // 2`; upper = `spine[:mid + 1]`, lower = `spine[mid:]` (they share the mid point).

- [ ] **Step 1: Write keypoints module with the Task 1 numbers**

`spine_service/keypoints.py` — put the count and the spine indices you recorded in Task 1 Step 5 into `NUM_KEYPOINTS` and `SPINE_CHAIN` (top → bottom):
```python
"""SpinePose output indices -> named keypoints. Indices verified in Task 1 (see debug_side.png)."""
from dataclasses import dataclass

import numpy as np

from spine_service.geometry import Point

NUM_KEYPOINTS = 37  # from Task 1 Step 5 output
BODY_INDEX: dict[str, int] = {  # COCO-17 order, verified in Task 1
    "nose": 0, "ear_l": 3, "ear_r": 4,
    "shoulder_l": 5, "shoulder_r": 6,
    "hip_l": 11, "hip_r": 12,
    "knee_l": 13, "knee_r": 14,
    "ankle_l": 15, "ankle_r": 16,
}
SPINE_CHAIN: list[int] = [
    # Task 1 Step 5: spine indices ordered neck base (C7) -> sacrum, >= 5 entries
]


@dataclass(frozen=True)
class NamedKeypoints:
    points: dict[str, Point]
    scores: dict[str, float]
    spine: list[Point]
    spine_scores: list[float]


def to_named(kpts: np.ndarray, scores: np.ndarray) -> NamedKeypoints:
    if kpts.shape[0] != NUM_KEYPOINTS:
        raise ValueError(f"expected {NUM_KEYPOINTS} keypoints, got {kpts.shape[0]}")
    pt = lambda i: (float(kpts[i, 0]), float(kpts[i, 1]))
    return NamedKeypoints(
        points={n: pt(i) for n, i in BODY_INDEX.items()},
        scores={n: float(scores[i]) for n, i in BODY_INDEX.items()},
        spine=[pt(i) for i in SPINE_CHAIN],
        spine_scores=[float(scores[i]) for i in SPINE_CHAIN],
    )


def pick_side(kp: NamedKeypoints, base: str) -> Point:
    left, right = f"{base}_l", f"{base}_r"
    return kp.points[left] if kp.scores[left] >= kp.scores[right] else kp.points[right]
```

- [ ] **Step 2: Write test helpers**

`tests/helpers.py`:
```python
import numpy as np

from spine_service.keypoints import BODY_INDEX, NUM_KEYPOINTS, SPINE_CHAIN


def make_raw(points: dict, spine: list, score: float = 0.9):
    """Build fake SpinePose output arrays from named points + spine chain."""
    if len(spine) != len(SPINE_CHAIN):
        raise ValueError(f"need {len(SPINE_CHAIN)} spine points, got {len(spine)}")
    kpts = np.zeros((NUM_KEYPOINTS, 2), dtype=np.float32)
    scores = np.full(NUM_KEYPOINTS, score, dtype=np.float32)
    for name, xy in points.items():
        kpts[BODY_INDEX[name]] = xy
    for idx, xy in zip(SPINE_CHAIN, spine):
        kpts[idx] = xy
    return kpts, scores


def straight_spine(top=(100.0, 100.0), bottom=(100.0, 300.0)):
    n = len(SPINE_CHAIN)
    return [
        (top[0] + (bottom[0] - top[0]) * i / (n - 1), top[1] + (bottom[1] - top[1]) * i / (n - 1))
        for i in range(n)
    ]


def upright_body():
    return {
        "nose": (110.0, 50.0), "ear_l": (100.0, 60.0), "ear_r": (100.0, 60.0),
        "shoulder_l": (80.0, 100.0), "shoulder_r": (120.0, 100.0),
        "hip_l": (90.0, 300.0), "hip_r": (110.0, 300.0),
        "knee_l": (90.0, 400.0), "knee_r": (110.0, 400.0),
        "ankle_l": (90.0, 500.0), "ankle_r": (110.0, 500.0),
    }
```

- [ ] **Step 3: Write the failing tests**

`tests/test_keypoints.py`:
```python
import numpy as np
import pytest

from spine_service.keypoints import BODY_INDEX, NUM_KEYPOINTS, SPINE_CHAIN, pick_side, to_named
from tests.helpers import make_raw, straight_spine, upright_body


def test_spine_chain_filled_and_valid():
    assert len(SPINE_CHAIN) >= 5
    assert len(set(SPINE_CHAIN)) == len(SPINE_CHAIN)
    assert all(0 <= i < NUM_KEYPOINTS for i in SPINE_CHAIN)
    assert set(SPINE_CHAIN).isdisjoint(BODY_INDEX.values())


def test_to_named_maps_points():
    kp = to_named(*make_raw(upright_body(), straight_spine()))
    assert kp.points["shoulder_l"] == (80.0, 100.0)
    assert kp.spine[0] == pytest.approx((100.0, 100.0))
    assert kp.spine[-1] == pytest.approx((100.0, 300.0))
    assert len(kp.spine_scores) == len(SPINE_CHAIN)


def test_to_named_rejects_wrong_count():
    with pytest.raises(ValueError):
        to_named(np.zeros((5, 2)), np.zeros(5))


def test_pick_side_uses_higher_score():
    kpts, scores = make_raw({**upright_body(), "ear_r": (130.0, 60.0)}, straight_spine())
    scores[BODY_INDEX["ear_l"]] = 0.1
    assert pick_side(to_named(kpts, scores), "ear") == (130.0, 60.0)
```

`tests/test_angles.py`:
```python
import math

import pytest

from spine_service.angles import compute_angles, region_confidence
from spine_service.contract import REGION_IDS
from spine_service.keypoints import BODY_INDEX, SPINE_CHAIN, to_named
from tests.helpers import make_raw, straight_spine, upright_body


def kp_of(body=None, spine=None, score=0.9):
    return to_named(*make_raw(body or upright_body(), spine or straight_spine(), score))


def test_side_upright_all_zero():
    a = compute_angles(kp_of(), "side_stance")
    assert set(a) == set(REGION_IDS)
    assert a["neck"]["forward_deg"] == pytest.approx(0, abs=1e-6)
    assert a["upper_back"]["kyphosis_deg"] == pytest.approx(0, abs=1e-6)
    assert a["lower_back"]["lordosis_deg"] == pytest.approx(0, abs=1e-6)
    assert a["pelvis"]["tilt_deg"] == pytest.approx(0, abs=1e-6)
    assert a["shoulders"] == {}


def test_forward_head_45():
    body = {**upright_body(), "ear_l": (130.0, 70.0), "ear_r": (130.0, 70.0)}
    a = compute_angles(kp_of(body=body), "side_stance")
    assert a["neck"]["forward_deg"] == pytest.approx(45)


def test_upper_back_bend_detected():
    n = len(SPINE_CHAIN)
    spacing = 200 / (n - 1)
    spine = [(100.0 if i <= 1 else 100.0 + (i - 1) * 10.0, 100.0 + i * spacing) for i in range(n)]
    a = compute_angles(kp_of(spine=spine), "side_stance")
    assert a["upper_back"]["kyphosis_deg"] == pytest.approx(math.degrees(math.atan2(10, spacing)), abs=0.01)
    assert a["lower_back"]["lordosis_deg"] == pytest.approx(0, abs=1e-6)


def test_front_shoulder_and_pelvis_level():
    body = {**upright_body(), "shoulder_r": (120.0, 110.0)}
    a = compute_angles(kp_of(body=body), "front_stance")
    assert a["shoulders"]["height_diff_deg"] == pytest.approx(math.degrees(math.atan2(10, 40)))
    assert a["pelvis"]["obliquity_deg"] == pytest.approx(0)
    assert "lateral_deg" in a["upper_back"] and "lateral_deg" in a["lower_back"]
    assert a["neck"] == {}


def test_walking_only_levels():
    a = compute_angles(kp_of(), "walking")
    assert set(a["shoulders"]) == {"height_diff_deg"}
    assert set(a["pelvis"]) == {"obliquity_deg"}
    assert a["upper_back"] == {} and a["lower_back"] == {} and a["neck"] == {}


def test_short_spine_raises(monkeypatch):
    import spine_service.angles as angles_mod
    monkeypatch.setattr(angles_mod, "MIN_SPINE_POINTS", len(SPINE_CHAIN) + 1)
    with pytest.raises(ValueError):
        angles_mod.compute_angles(kp_of(), "side_stance")


def test_region_confidence_is_min_of_used_scores():
    kpts, scores = make_raw(upright_body(), straight_spine())
    scores[BODY_INDEX["shoulder_r"]] = 0.4
    kp = to_named(kpts, scores)
    assert region_confidence(kp, "shoulders") == pytest.approx(0.4)
    assert region_confidence(kp, "neck") == pytest.approx(0.9)
```

- [ ] **Step 4: Run tests to verify they fail**

Run: `uv run pytest tests/test_keypoints.py tests/test_angles.py -v`
Expected: FAIL — `ModuleNotFoundError: spine_service.angles` (and `test_spine_chain_filled_and_valid` fails if `SPINE_CHAIN` still empty → fill it from Task 1).

- [ ] **Step 5: Implement angles**

`spine_service/angles.py`:
```python
"""Step + keypoints -> region angles. Screening proxies, not clinical angles."""
from spine_service.contract import REGION_IDS, RegionId, Step
from spine_service.geometry import angle_from_horizontal, angle_from_vertical, bend_deg
from spine_service.keypoints import NamedKeypoints, pick_side

MIN_SPINE_POINTS = 5

SIDE_STEPS = {"side_stance"}
FRONTAL_STEPS = {"front_stance", "back_stance"}
SHOULDER_STEPS = {"front_stance", "back_stance", "forward_bend", "shoulder_abduction", "walking"}
PELVIS_LEVEL_STEPS = {"front_stance", "back_stance", "walking"}


def _halves(spine):
    mid = len(spine) // 2
    return spine[: mid + 1], spine[mid:]


def compute_angles(kp: NamedKeypoints, step: Step) -> dict[RegionId, dict[str, float]]:
    if len(kp.spine) < MIN_SPINE_POINTS:
        raise ValueError(f"need >= {MIN_SPINE_POINTS} spine points, got {len(kp.spine)}")
    out: dict[RegionId, dict[str, float]] = {r: {} for r in REGION_IDS}
    upper, lower = _halves(kp.spine)
    if step in SIDE_STEPS:
        out["neck"]["forward_deg"] = abs(angle_from_vertical(pick_side(kp, "ear"), kp.spine[0]))
        out["upper_back"]["kyphosis_deg"] = bend_deg(upper)
        out["lower_back"]["lordosis_deg"] = bend_deg(lower)
        out["pelvis"]["tilt_deg"] = abs(angle_from_vertical(kp.spine[-2], kp.spine[-1]))
    if step in FRONTAL_STEPS:
        out["upper_back"]["lateral_deg"] = bend_deg(upper)
        out["lower_back"]["lateral_deg"] = bend_deg(lower)
    if step in SHOULDER_STEPS:
        out["shoulders"]["height_diff_deg"] = angle_from_horizontal(kp.points["shoulder_l"], kp.points["shoulder_r"])
    if step in PELVIS_LEVEL_STEPS:
        out["pelvis"]["obliquity_deg"] = angle_from_horizontal(kp.points["hip_l"], kp.points["hip_r"])
    return out


def region_confidence(kp: NamedKeypoints, region: RegionId) -> float:
    upper_n = len(kp.spine) // 2 + 1
    s = kp.scores
    used = {
        "neck": [max(s["ear_l"], s["ear_r"]), kp.spine_scores[0]],
        "upper_back": kp.spine_scores[:upper_n],
        "lower_back": kp.spine_scores[upper_n - 1:],
        "pelvis": [s["hip_l"], s["hip_r"], kp.spine_scores[-1]],
        "shoulders": [s["shoulder_l"], s["shoulder_r"]],
    }[region]
    return float(min(used))
```

- [ ] **Step 6: Run tests to verify they pass**

Run: `uv run pytest tests/test_keypoints.py tests/test_angles.py -v`
Expected: all PASS.

- [ ] **Step 7: Commit**

```bash
git add -A && git commit -m "feat: keypoint map and per-step region angles"
```

---

### Task 5: Thresholds, status and quality gate

**Files:**
- Create: `config/thresholds.json`, `spine_service/status.py`, `tests/test_status.py`

**Interfaces:**
- Consumes: `NamedKeypoints` (Task 4), `compute_angles`, `MIN_SPINE_POINTS` (Task 4), `Quality`, `Status`, `RegionId`, `MEASURE_STEPS` (Task 2).
- Produces:
  - `DEFAULT_THRESHOLDS: Path` (= `<repo>/config/thresholds.json`)
  - `load_thresholds(path) -> dict[str, dict[str, list[float]]]` — ignores keys starting with `_`
  - `classify(value: float, rule: dict[str, list[float]]) -> Status`
  - `region_status(region: RegionId, angles: dict[str, float], thresholds) -> Status`
  - `quality_gate(kp: NamedKeypoints) -> Quality`

Rule shape: `{"normal": [lo, hi], "watch": [lo, hi]}`. Inside normal → `normal`, inside watch → `watch`, else `check`. Region status = worst of its metrics; no metrics → `unknown`.

- [ ] **Step 1: Write the config (uncalibrated demo values, replaced in Task 12)**

`config/thresholds.json`:
```json
{
  "_note": "UNCALIBRATED demo values. Replaced in Task 12 from team scans. Owner: Allen.",
  "neck.forward_deg":          {"normal": [0, 15], "watch": [15, 25]},
  "upper_back.kyphosis_deg":   {"normal": [0, 25], "watch": [25, 40]},
  "upper_back.lateral_deg":    {"normal": [0, 4],  "watch": [4, 8]},
  "lower_back.lordosis_deg":   {"normal": [0, 25], "watch": [25, 40]},
  "lower_back.lateral_deg":    {"normal": [0, 4],  "watch": [4, 8]},
  "pelvis.tilt_deg":           {"normal": [0, 15], "watch": [15, 25]},
  "pelvis.obliquity_deg":      {"normal": [0, 2],  "watch": [2, 4]},
  "shoulders.height_diff_deg": {"normal": [0, 2],  "watch": [2, 4]}
}
```

- [ ] **Step 2: Write the failing test**

`tests/test_status.py`:
```python
import pytest

from spine_service.angles import compute_angles
from spine_service.contract import MEASURE_STEPS
from spine_service.keypoints import BODY_INDEX, SPINE_CHAIN, to_named
from spine_service.status import DEFAULT_THRESHOLDS, classify, load_thresholds, quality_gate, region_status
from tests.helpers import make_raw, straight_spine, upright_body

RULE = {"normal": [0, 10], "watch": [10, 20]}


def test_classify_bands():
    assert classify(5, RULE) == "normal"
    assert classify(10, RULE) == "normal"
    assert classify(15, RULE) == "watch"
    assert classify(25, RULE) == "check"


def test_region_status_worst_wins_and_empty_unknown():
    th = {"x.a": RULE, "x.b": RULE}
    assert region_status("x", {"a": 5, "b": 25}, th) == "check"
    assert region_status("x", {"a": 5, "b": 15}, th) == "watch"
    assert region_status("x", {}, th) == "unknown"


def test_config_covers_every_metric():
    th = load_thresholds(DEFAULT_THRESHOLDS)
    assert "_note" not in th
    kp = to_named(*make_raw(upright_body(), straight_spine()))
    for step in MEASURE_STEPS:
        for region, metrics in compute_angles(kp, step).items():
            for m in metrics:
                assert f"{region}.{m}" in th, f"missing threshold {region}.{m}"


def test_quality_ok():
    q = quality_gate(to_named(*make_raw(upright_body(), straight_spine())))
    assert q.ok and q.issues == [] and q.confidence == pytest.approx(0.9)


def test_quality_low_spine_score_fails():
    kpts, scores = make_raw(upright_body(), straight_spine())
    scores[SPINE_CHAIN[2]] = 0.1
    q = quality_gate(to_named(kpts, scores))
    assert not q.ok and "low_confidence:spine" in q.issues


def test_quality_low_hip_fails():
    kpts, scores = make_raw(upright_body(), straight_spine())
    scores[BODY_INDEX["hip_l"]] = 0.1
    q = quality_gate(to_named(kpts, scores))
    assert "low_confidence:hip_l" in q.issues


def test_quality_low_mean_fails():
    q = quality_gate(to_named(*make_raw(upright_body(), straight_spine(), score=0.4)))
    assert not q.ok and "low_mean_confidence" in q.issues
```

- [ ] **Step 3: Run test to verify it fails**

Run: `uv run pytest tests/test_status.py -v`
Expected: FAIL, `ModuleNotFoundError: spine_service.status`.

- [ ] **Step 4: Implement**

`spine_service/status.py`:
```python
import json
from pathlib import Path

import numpy as np

from spine_service.angles import MIN_SPINE_POINTS
from spine_service.contract import Quality, Status
from spine_service.keypoints import NamedKeypoints

DEFAULT_THRESHOLDS = Path(__file__).resolve().parents[1] / "config" / "thresholds.json"
MIN_KP_SCORE = 0.3
MIN_MEAN_SCORE = 0.5
GATE_BODY = ("shoulder_l", "shoulder_r", "hip_l", "hip_r")
_RANK = {"normal": 0, "watch": 1, "check": 2}

Thresholds = dict[str, dict[str, list[float]]]


def load_thresholds(path) -> Thresholds:
    raw = json.loads(Path(path).read_text())
    return {k: v for k, v in raw.items() if not k.startswith("_")}


def classify(value: float, rule: dict[str, list[float]]) -> Status:
    lo, hi = rule["normal"]
    if lo <= value <= hi:
        return "normal"
    lo, hi = rule["watch"]
    if lo <= value <= hi:
        return "watch"
    return "check"


def region_status(region: str, angles: dict[str, float], thresholds: Thresholds) -> Status:
    if not angles:
        return "unknown"
    statuses = [classify(v, thresholds[f"{region}.{m}"]) for m, v in angles.items()]
    return max(statuses, key=_RANK.__getitem__)


def quality_gate(kp: NamedKeypoints) -> Quality:
    issues: list[str] = []
    used = list(kp.spine_scores) + [kp.scores[n] for n in GATE_BODY]
    mean = float(np.mean(used)) if used else 0.0
    if len(kp.spine) < MIN_SPINE_POINTS:
        issues.append("spine_too_short")
    if kp.spine_scores and min(kp.spine_scores) < MIN_KP_SCORE:
        issues.append("low_confidence:spine")
    for name in GATE_BODY:
        if kp.scores[name] < MIN_KP_SCORE:
            issues.append(f"low_confidence:{name}")
    if mean < MIN_MEAN_SCORE:
        issues.append("low_mean_confidence")
    return Quality(ok=not issues, confidence=round(min(max(mean, 0.0), 1.0), 3), issues=issues)
```

- [ ] **Step 5: Run test to verify it passes**

Run: `uv run pytest tests/test_status.py -v`
Expected: all PASS.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat: thresholds config, status classification, quality gate"
```

---

### Task 6: Bone rotations for three.js

**Files:**
- Create: `spine_service/bones.py`, `tests/test_bones.py`

**Interfaces:**
- Consumes: `resample_chain`, `angle_from_vertical`, `signed_level_deg` (Task 3), `NamedKeypoints`, `pick_side` (Task 4), `Step` (Task 2).
- Produces:
  - `SPINE_BONES: list[str]` = `C1..C7, T1..T12, L1..L5` (24, top → bottom)
  - `spine_bone_rotations(spine: list[Point], step: Step, facing: float = 1.0) -> dict[str, tuple[float, float, float]]`
  - `girdle_bones(kp: NamedKeypoints, step: Step) -> dict[str, tuple[float, float, float]]` — keys `shoulder_girdle`, `pelvis`
  - `facing_sign(kp: NamedKeypoints) -> float` — `1.0` if nose is at larger x than the ear, else `-1.0`

Rig convention (goes into `docs/contract-notes.md` in Task 13):
- Spine chain parent order: root → L5 → L4 → … → C1 → skull. **L5 is relative to world-up**, each bone above is relative to its parent (local rotation).
- Side view → rotation on **x** (+ = forward flexion). Front view → **z**. Back view → z with sign flipped.
- `pelvis` / `shoulder_girdle` z = signed level angle; they are NOT parents of L5.

- [ ] **Step 1: Write the failing test**

`tests/test_bones.py`:
```python
import pytest

from spine_service.bones import SPINE_BONES, facing_sign, girdle_bones, spine_bone_rotations
from spine_service.keypoints import to_named
from tests.helpers import make_raw, straight_spine, upright_body


def test_bone_names():
    assert len(SPINE_BONES) == 24
    assert SPINE_BONES[0] == "C1" and SPINE_BONES[7] == "T1" and SPINE_BONES[-1] == "L5"


def test_straight_spine_all_zero():
    rot = spine_bone_rotations([(100, 0), (100, 100), (100, 200)], "side_stance")
    assert set(rot) == set(SPINE_BONES)
    assert all(v == pytest.approx((0, 0, 0), abs=1e-6) for v in rot.values())


def test_side_bend_locals_telescope():
    rot = spine_bone_rotations([(100, 0), (100, 100), (150, 200)], "side_stance", facing=1.0)
    assert rot["L5"][0] == pytest.approx(-26.565, abs=0.01)   # bottom segment lean
    assert sum(v[0] for v in rot.values()) == pytest.approx(0, abs=0.05)  # top segment vertical (2dp rounding)
    assert all(v[1] == 0 and v[2] == 0 for v in rot.values())


def test_facing_flips_sign():
    a = spine_bone_rotations([(100, 0), (100, 100), (150, 200)], "side_stance", facing=1.0)
    b = spine_bone_rotations([(100, 0), (100, 100), (150, 200)], "side_stance", facing=-1.0)
    assert a["L5"][0] == pytest.approx(-b["L5"][0])


def test_front_uses_z_back_flips():
    f = spine_bone_rotations([(100, 0), (100, 100), (150, 200)], "front_stance")
    k = spine_bone_rotations([(100, 0), (100, 100), (150, 200)], "back_stance")
    assert f["L5"][0] == 0 and f["L5"][2] == pytest.approx(-26.565, abs=0.01)
    assert k["L5"][2] == pytest.approx(26.565, abs=0.01)


def test_girdle_front_and_side():
    body = {**upright_body(), "shoulder_r": (120.0, 90.0)}  # image-right shoulder higher
    kp = to_named(*make_raw(body, straight_spine()))
    g = girdle_bones(kp, "front_stance")
    assert g["shoulder_girdle"][2] > 0 and g["pelvis"] == pytest.approx((0, 0, 0))
    assert girdle_bones(kp, "side_stance") == {}


def test_facing_sign():
    kp = to_named(*make_raw(upright_body(), straight_spine()))  # nose x 110 > ear x 100
    assert facing_sign(kp) == 1.0
```

- [ ] **Step 2: Run test to verify it fails**

Run: `uv run pytest tests/test_bones.py -v`
Expected: FAIL, `ModuleNotFoundError`.

- [ ] **Step 3: Implement**

`spine_service/bones.py`:
```python
"""Spine chain -> per-bone local rotations (degrees) for three.js."""
from spine_service.contract import Step
from spine_service.geometry import Point, angle_from_vertical, resample_chain, signed_level_deg
from spine_service.keypoints import NamedKeypoints, pick_side

SPINE_BONES: list[str] = (
    [f"C{i}" for i in range(1, 8)] + [f"T{i}" for i in range(1, 13)] + [f"L{i}" for i in range(1, 6)]
)
GIRDLE_STEPS = {"front_stance", "back_stance", "forward_bend", "shoulder_abduction", "walking"}
Rot = tuple[float, float, float]


def _axis(angle: float, step: Step, facing: float) -> Rot:
    if step == "side_stance":
        return (round(angle * facing, 2), 0.0, 0.0)
    if step == "back_stance":
        return (0.0, 0.0, round(-angle, 2))
    return (0.0, 0.0, round(angle, 2))


def spine_bone_rotations(spine: list[Point], step: Step, facing: float = 1.0) -> dict[str, Rot]:
    n = len(SPINE_BONES)
    pts = resample_chain(spine, n + 1)  # top -> bottom; segment i = bone i
    absolute = [angle_from_vertical(pts[i], pts[i + 1]) for i in range(n)]
    rot: dict[str, Rot] = {}
    for i in range(n - 1, -1, -1):  # bottom-up: L5 relative to world-up, rest to parent below
        parent = absolute[i + 1] if i < n - 1 else 0.0
        rot[SPINE_BONES[i]] = _axis(absolute[i] - parent, step, facing)
    return rot


def girdle_bones(kp: NamedKeypoints, step: Step) -> dict[str, Rot]:
    if step not in GIRDLE_STEPS:
        return {}
    sign = -1.0 if step == "back_stance" else 1.0
    sh = signed_level_deg(kp.points["shoulder_l"], kp.points["shoulder_r"]) * sign
    hp = signed_level_deg(kp.points["hip_l"], kp.points["hip_r"]) * sign
    return {"shoulder_girdle": (0.0, 0.0, round(sh, 2)), "pelvis": (0.0, 0.0, round(hp, 2))}


def facing_sign(kp: NamedKeypoints) -> float:
    return 1.0 if kp.points["nose"][0] >= pick_side(kp, "ear")[0] else -1.0
```

- [ ] **Step 4: Run test to verify it passes**

Run: `uv run pytest tests/test_bones.py -v`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: per-vertebra and girdle bone rotations"
```

---

### Task 7: Smoother + pipeline

**Files:**
- Create: `spine_service/smoother.py`, `spine_service/pipeline.py`, `tests/test_smoother.py`, `tests/test_pipeline.py`

**Interfaces:**
- Consumes: everything from Tasks 2–6.
- Produces:
  - `AngleSmoother(alpha: float = 0.4)`, `.smooth(session_id: str, step: str, values: dict[str, float]) -> dict[str, float]` — EMA per key; state for a session resets when its step changes.
  - `MODEL_INFO: ModelInfo` (`spinepose-medium` / `pretrained`)
  - `Pipeline(estimator, thresholds, smoother=None)`, `.process(image_bgr, session_id: str, step: Step, timestamp_ms: int) -> SpinalStatus`. `estimator` is any callable `image -> (kpts, scores) | None` (real: `SpinePoseRunner`; tests: a fake).

- [ ] **Step 1: Write failing smoother test**

`tests/test_smoother.py`:
```python
import pytest

from spine_service.smoother import AngleSmoother


def test_first_value_passes_through_then_ema():
    s = AngleSmoother(alpha=0.4)
    assert s.smooth("a", "side_stance", {"k": 0.0}) == {"k": 0.0}
    assert s.smooth("a", "side_stance", {"k": 10.0}) == {"k": pytest.approx(4.0)}


def test_step_change_resets():
    s = AngleSmoother(alpha=0.4)
    s.smooth("a", "side_stance", {"k": 0.0})
    assert s.smooth("a", "front_stance", {"k": 10.0}) == {"k": 10.0}


def test_sessions_independent():
    s = AngleSmoother(alpha=0.4)
    s.smooth("a", "side_stance", {"k": 0.0})
    assert s.smooth("b", "side_stance", {"k": 10.0}) == {"k": 10.0}
```

- [ ] **Step 2: Run, verify fail**

Run: `uv run pytest tests/test_smoother.py -v` → FAIL (`ModuleNotFoundError`).

- [ ] **Step 3: Implement smoother**

`spine_service/smoother.py`:
```python
class AngleSmoother:
    """Exponential moving average per (session, key). Resets when a session changes step."""

    def __init__(self, alpha: float = 0.4):
        self.alpha = alpha
        self._state: dict[tuple[str, str], float] = {}
        self._step: dict[str, str] = {}

    def smooth(self, session_id: str, step: str, values: dict[str, float]) -> dict[str, float]:
        if self._step.get(session_id) != step:
            self._state = {k: v for k, v in self._state.items() if k[0] != session_id}
            self._step[session_id] = step
        out: dict[str, float] = {}
        for key, v in values.items():
            prev = self._state.get((session_id, key))
            s = v if prev is None else self.alpha * v + (1 - self.alpha) * prev
            self._state[(session_id, key)] = s
            out[key] = s
        return out
```

- [ ] **Step 4: Run, verify pass**

Run: `uv run pytest tests/test_smoother.py -v` → 3 PASS.

- [ ] **Step 5: Write failing pipeline test**

`tests/test_pipeline.py`:
```python
import numpy as np

from spine_service.contract import SpinalStatus
from spine_service.pipeline import Pipeline
from spine_service.status import DEFAULT_THRESHOLDS, load_thresholds
from tests.helpers import make_raw, straight_spine, upright_body

IMG = np.zeros((480, 640, 3), dtype=np.uint8)
TH = load_thresholds(DEFAULT_THRESHOLDS)


def regions(s: SpinalStatus):
    return {r.id: r for r in s.regions}


def test_upright_side_stance():
    p = Pipeline(lambda img: make_raw(upright_body(), straight_spine()), TH)
    s = p.process(IMG, "s1", "side_stance", 123)
    SpinalStatus.model_validate_json(s.model_dump_json())
    r = regions(s)
    assert s.quality.ok and s.step == "side_stance" and s.timestamp_ms == 123
    assert r["neck"].status == "normal" and "forward_deg" in r["neck"].angles
    assert r["shoulders"].status == "unknown" and r["shoulders"].confidence == 0.0
    assert "L5" in s.bones and "C1" in s.bones


def test_no_person_all_unknown():
    s = Pipeline(lambda img: None, TH).process(IMG, "s1", "side_stance", 1)
    assert not s.quality.ok and s.quality.issues == ["no_person"]
    assert all(r.status == "unknown" and r.angles == {} for r in s.regions)
    assert s.bones == {}


def test_low_quality_all_unknown():
    p = Pipeline(lambda img: make_raw(upright_body(), straight_spine(), score=0.2), TH)
    s = p.process(IMG, "s1", "front_stance", 1)
    assert not s.quality.ok
    assert all(r.status == "unknown" for r in s.regions)


def test_front_shoulder_tilt_flags():
    body = {**upright_body(), "shoulder_r": (120.0, 110.0)}  # ~14 deg
    p = Pipeline(lambda img: make_raw(body, straight_spine()), TH)
    s = p.process(IMG, "s1", "front_stance", 1)
    assert regions(s)["shoulders"].status == "check"
    assert "shoulder_girdle" in s.bones
```

- [ ] **Step 6: Run, verify fail**

Run: `uv run pytest tests/test_pipeline.py -v` → FAIL (`ModuleNotFoundError`).

- [ ] **Step 7: Implement pipeline**

`spine_service/pipeline.py`:
```python
"""image -> SpinalStatus. Estimator is injected so tests never load the model."""
from typing import Callable

import numpy as np

from spine_service.angles import compute_angles, region_confidence
from spine_service.bones import facing_sign, girdle_bones, spine_bone_rotations
from spine_service.contract import REGION_IDS, ModelInfo, Quality, Region, SpinalStatus, Step
from spine_service.keypoints import to_named
from spine_service.smoother import AngleSmoother
from spine_service.status import Thresholds, quality_gate, region_status

MODEL_INFO = ModelInfo(name="spinepose-medium", version="pretrained")
Estimator = Callable[[np.ndarray], "tuple[np.ndarray, np.ndarray] | None"]


class Pipeline:
    def __init__(self, estimator: Estimator, thresholds: Thresholds, smoother: AngleSmoother | None = None):
        self.estimator = estimator
        self.thresholds = thresholds
        self.smoother = smoother or AngleSmoother()

    def _unknown(self, session_id: str, step: Step, ts: int, quality: Quality) -> SpinalStatus:
        return SpinalStatus(
            session_id=session_id, step=step, timestamp_ms=ts, quality=quality, model=MODEL_INFO,
            regions=[Region(id=r, angles={}, status="unknown", confidence=0.0) for r in REGION_IDS],
            bones={},
        )

    def process(self, image_bgr: np.ndarray, session_id: str, step: Step, timestamp_ms: int) -> SpinalStatus:
        raw = self.estimator(image_bgr)
        if raw is None:
            return self._unknown(session_id, step, timestamp_ms, Quality(ok=False, confidence=0.0, issues=["no_person"]))
        kp = to_named(*raw)
        quality = quality_gate(kp)
        if not quality.ok:
            return self._unknown(session_id, step, timestamp_ms, quality)

        angles = compute_angles(kp, step)
        bones = spine_bone_rotations(kp.spine, step, facing_sign(kp)) | girdle_bones(kp, step)

        flat = {f"a|{r}|{m}": v for r, ms in angles.items() for m, v in ms.items()}
        flat |= {f"b|{b}|{i}": v for b, xyz in bones.items() for i, v in enumerate(xyz)}
        sm = self.smoother.smooth(session_id, step, flat)

        angles_s: dict[str, dict[str, float]] = {r: {} for r in REGION_IDS}
        bones_s: dict[str, list[float]] = {b: [0.0, 0.0, 0.0] for b in bones}
        for key, v in sm.items():
            kind, name, sub = key.split("|")
            if kind == "a":
                angles_s[name][sub] = round(v, 2)
            else:
                bones_s[name][int(sub)] = round(v, 2)

        regions = [
            Region(
                id=r,
                angles=angles_s[r],
                status=region_status(r, angles_s[r], self.thresholds),
                confidence=round(region_confidence(kp, r), 3) if angles_s[r] else 0.0,
            )
            for r in REGION_IDS
        ]
        return SpinalStatus(
            session_id=session_id, step=step, timestamp_ms=timestamp_ms, quality=quality, model=MODEL_INFO,
            regions=regions, bones={b: tuple(v) for b, v in bones_s.items()},
        )
```

- [ ] **Step 8: Run all tests**

Run: `uv run pytest -v`
Expected: all PASS.

- [ ] **Step 9: Commit**

```bash
git add -A && git commit -m "feat: smoothing and end-to-end pipeline"
```

---

### Task 8: Live debug, recorder, validator → fixtures for UI team (send tonight)

**Files:**
- Create: `scripts/live_debug.py`, `scripts/record_stream.py`, `scripts/validate_stream.py`, `docs/testing.md`
- Generate: `fixtures/<step>.jsonl` (one per protocol step)

**Interfaces:**
- Consumes: `Pipeline`, `SpinePoseRunner`, `load_thresholds`, `DEFAULT_THRESHOLDS`, `SpinalStatus`.
- Produces: JSONL files, one `SpinalStatus` per line, ≥100 lines each — the "recorded test stream" from the design doc's risk table.

- [ ] **Step 1: Live debug viewer**

`scripts/live_debug.py`:
```python
"""uv run python scripts/live_debug.py side_stance  — q to quit."""
import sys
import time

import cv2

from spine_service.estimator import SpinePoseRunner
from spine_service.keypoints import to_named
from spine_service.pipeline import Pipeline
from spine_service.status import DEFAULT_THRESHOLDS, load_thresholds

COLORS = {"normal": (0, 200, 0), "watch": (0, 200, 255), "check": (0, 0, 255), "unknown": (150, 150, 150)}


def main():
    step = sys.argv[1] if len(sys.argv) > 1 else "side_stance"
    runner = SpinePoseRunner()
    pipe = Pipeline(runner, load_thresholds(DEFAULT_THRESHOLDS))
    cap = cv2.VideoCapture(0)
    t0, frames = time.time(), 0
    while True:
        ok, img = cap.read()
        if not ok:
            break
        status = pipe.process(img, "debug", step, int(time.time() * 1000))
        raw = runner(img)
        if raw is not None:
            for x, y in to_named(*raw).spine:
                cv2.circle(img, (int(x), int(y)), 4, (255, 0, 255), -1)
        for i, r in enumerate(status.regions):
            txt = f"{r.id}: {r.status} {r.angles}"
            cv2.putText(img, txt, (10, 25 + 22 * i), cv2.FONT_HERSHEY_SIMPLEX, 0.5, COLORS[r.status], 1)
        frames += 1
        fps = frames / (time.time() - t0)
        cv2.putText(img, f"{fps:.1f} fps  q={status.quality.ok} {status.quality.issues}", (10, img.shape[0] - 10),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 255, 255), 1)
        cv2.imshow("cuelab spine debug", img)
        if cv2.waitKey(1) & 0xFF == ord("q"):
            break
    cap.release()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
```
(The runner runs twice per frame here; FPS shown is pessimistic. Fine for debug.)

Run: `uv run python scripts/live_debug.py side_stance`
Expected: window with magenta spine dots on your back line, region text, FPS. Lean head forward → neck goes watch/check. Fix any obviously wrong direction now (e.g. spine order reversed → reverse `SPINE_CHAIN`).

- [ ] **Step 2: Recorder**

`scripts/record_stream.py`:
```python
"""uv run python scripts/record_stream.py side_stance 100 fixtures/side_stance.jsonl [session_id]"""
import sys
import time

import cv2

from spine_service.estimator import SpinePoseRunner
from spine_service.pipeline import Pipeline
from spine_service.status import DEFAULT_THRESHOLDS, load_thresholds


def main():
    step, n, out = sys.argv[1], int(sys.argv[2]), sys.argv[3]
    session = sys.argv[4] if len(sys.argv) > 4 else "demo-persona-01"
    pipe = Pipeline(SpinePoseRunner(), load_thresholds(DEFAULT_THRESHOLDS))
    cap = cv2.VideoCapture(0)
    print("recording starts in 3 s, get into position")
    time.sleep(3)
    written = 0
    with open(out, "w", encoding="utf-8") as f:
        while written < n:
            ok, img = cap.read()
            if not ok:
                break
            s = pipe.process(img, session, step, int(time.time() * 1000))
            f.write(s.model_dump_json() + "\n")
            written += 1
    cap.release()
    print(f"wrote {written} frames to {out}")


if __name__ == "__main__":
    main()
```

- [ ] **Step 3: Validator (design doc test "schema check on 100 recorded frames")**

`scripts/validate_stream.py`:
```python
"""uv run python scripts/validate_stream.py fixtures/*.jsonl"""
import sys

from spine_service.contract import SpinalStatus

failed = False
for path in sys.argv[1:]:
    total = ok = bad_unknown = 0
    with open(path, encoding="utf-8") as f:
        for lineno, line in enumerate(f, 1):
            try:
                s = SpinalStatus.model_validate_json(line)
            except ValueError as e:
                print(f"{path}:{lineno} INVALID {e}")
                failed = True
                continue
            total += 1
            ok += s.quality.ok
            if not s.quality.ok and any(r.status != "unknown" for r in s.regions):
                bad_unknown += 1
    print(f"{path}: {total} frames, {ok} quality ok, {bad_unknown} failed-quality frames not 'unknown'")
    failed |= bad_unknown > 0 or total < 100
sys.exit(1 if failed else 0)
```

- [ ] **Step 4: Record all six steps**

Run each (stand in the matching pose; walk across the frame for `walking`):
```bash
uv run python scripts/record_stream.py front_stance 100 fixtures/front_stance.jsonl
uv run python scripts/record_stream.py side_stance 100 fixtures/side_stance.jsonl
uv run python scripts/record_stream.py back_stance 100 fixtures/back_stance.jsonl
uv run python scripts/record_stream.py forward_bend 100 fixtures/forward_bend.jsonl
uv run python scripts/record_stream.py shoulder_abduction 100 fixtures/shoulder_abduction.jsonl
uv run python scripts/record_stream.py walking 100 fixtures/walking.jsonl
uv run python scripts/validate_stream.py fixtures/*.jsonl
```
Expected: each file 100 frames, validator exit 0, most frames `quality ok`.

- [ ] **Step 5: Start the test log**

`docs/testing.md`:
```markdown
# Testing log

| Date | Test | Result | Who |
|---|---|---|---|
| 2026-12-04 | SpinalStatus schema check, 6 x 100 recorded frames (`validate_stream.py`) | <pass/fail + counts from Step 4> | <name> |
```
Fill the two `<...>` cells with the real result.

- [ ] **Step 6: Commit and hand off**

```bash
git add -A && git commit -m "feat: live debug, stream recorder/validator, recorded fixtures"
```
Send Manning: `fixtures/*.jsonl` + `contract/spinal_status.schema.json`. Tell them: one JSON per line, play at 15 lines/s.

---

### Task 9: WebSocket inference service

**Files:**
- Create: `spine_service/app.py`, `tests/test_app.py`

**Interfaces:**
- Consumes: `Pipeline`, `SpinalStatus`, `Step`, `MODEL_INFO`, `SpinePoseRunner`, `load_thresholds`, `DEFAULT_THRESHOLDS`.
- Produces:
  - `FrameIn(session_id: str, step: Step, timestamp_ms: int, image_b64: str)` — JPEG bytes base64
  - `decode_jpeg(b64: str) -> np.ndarray`
  - `create_app(pipeline: Pipeline) -> FastAPI` with `GET /health`, `WS /ws/infer`
  - `main()` → serves on `127.0.0.1:8001`

WS protocol: client sends one `FrameIn` JSON text message, waits for the reply (one `SpinalStatus` JSON, or `{"error": "..."}`), then sends the next frame. Request/reply pacing stops queue build-up on the GPU.

- [ ] **Step 1: Write the failing test**

`tests/test_app.py`:
```python
import base64
import json

import cv2
import numpy as np
from fastapi.testclient import TestClient

from spine_service.app import create_app
from spine_service.contract import SpinalStatus
from spine_service.pipeline import Pipeline
from spine_service.status import DEFAULT_THRESHOLDS, load_thresholds
from tests.helpers import make_raw, straight_spine, upright_body


def jpeg_b64():
    ok, buf = cv2.imencode(".jpg", np.zeros((64, 64, 3), dtype=np.uint8))
    return base64.b64encode(buf.tobytes()).decode()


def client():
    pipe = Pipeline(lambda img: make_raw(upright_body(), straight_spine()), load_thresholds(DEFAULT_THRESHOLDS))
    return TestClient(create_app(pipe))


def test_health():
    r = client().get("/health")
    assert r.status_code == 200 and r.json()["ok"] is True


def test_ws_returns_spinal_status():
    with client().websocket_connect("/ws/infer") as ws:
        ws.send_text(json.dumps({"session_id": "s", "step": "side_stance", "timestamp_ms": 5, "image_b64": jpeg_b64()}))
        s = SpinalStatus.model_validate(ws.receive_json())
        assert s.timestamp_ms == 5 and s.quality.ok


def test_ws_bad_message_returns_error_and_stays_open():
    with client().websocket_connect("/ws/infer") as ws:
        ws.send_text(json.dumps({"session_id": "s", "step": "nope", "timestamp_ms": 5, "image_b64": ""}))
        assert "error" in ws.receive_json()
        ws.send_text(json.dumps({"session_id": "s", "step": "side_stance", "timestamp_ms": 6, "image_b64": "!!!"}))
        assert "error" in ws.receive_json()
        ws.send_text(json.dumps({"session_id": "s", "step": "side_stance", "timestamp_ms": 7, "image_b64": jpeg_b64()}))
        assert ws.receive_json()["timestamp_ms"] == 7
```

- [ ] **Step 2: Run, verify fail**

Run: `uv run pytest tests/test_app.py -v` → FAIL (`ModuleNotFoundError`).

- [ ] **Step 3: Implement**

`spine_service/app.py`:
```python
import base64
import binascii

import cv2
import numpy as np
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from spine_service.contract import Step
from spine_service.pipeline import MODEL_INFO, Pipeline

UI_ORIGINS = ["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:3000"]


class FrameIn(BaseModel):
    session_id: str
    step: Step
    timestamp_ms: int
    image_b64: str


def decode_jpeg(b64: str) -> np.ndarray:
    try:
        data = base64.b64decode(b64, validate=True)
    except binascii.Error as e:
        raise ValueError(f"bad base64: {e}") from e
    img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("could not decode image")
    return img


def create_app(pipeline: Pipeline) -> FastAPI:
    app = FastAPI(title="CueLab spine inference")
    app.add_middleware(CORSMiddleware, allow_origins=UI_ORIGINS, allow_methods=["*"], allow_headers=["*"])

    @app.get("/health")
    def health():
        return {"ok": True, "model": MODEL_INFO.model_dump()}

    @app.websocket("/ws/infer")
    async def infer(ws: WebSocket):
        await ws.accept()
        try:
            while True:
                msg = await ws.receive_text()
                try:
                    frame = FrameIn.model_validate_json(msg)
                    img = decode_jpeg(frame.image_b64)
                except ValueError as e:  # pydantic ValidationError is a ValueError
                    await ws.send_json({"error": str(e)})
                    continue
                status = await run_in_threadpool(
                    pipeline.process, img, frame.session_id, frame.step, frame.timestamp_ms
                )
                await ws.send_text(status.model_dump_json())
        except WebSocketDisconnect:
            return

    return app


def main():
    import uvicorn

    from spine_service.estimator import SpinePoseRunner
    from spine_service.status import DEFAULT_THRESHOLDS, load_thresholds

    app = create_app(Pipeline(SpinePoseRunner(), load_thresholds(DEFAULT_THRESHOLDS)))
    uvicorn.run(app, host="127.0.0.1", port=8001)


if __name__ == "__main__":
    main()
```

- [ ] **Step 4: Run, verify pass**

Run: `uv run pytest -v` → all PASS.

- [ ] **Step 5: Manual smoke with real model**

Run: `uv run python -m spine_service.app` then in another terminal `curl http://127.0.0.1:8001/health`
Expected: `{"ok":true,"model":{"name":"spinepose-medium","version":"pretrained"}}`

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat: FastAPI WebSocket inference service"
```

---

### Task 10: Summary (median) endpoint

**Files:**
- Create: `spine_service/summary.py`, `tests/test_summary.py`
- Modify: `spine_service/app.py` (add `/summary` route inside `create_app`)

**Interfaces:**
- Consumes: `SpinalStatus`, `Region`, `Quality`, `REGION_IDS` (Task 2), `region_status`, `Thresholds` (Task 5).
- Produces: `summarize(frames: list[SpinalStatus], thresholds) -> SpinalStatus` with `step="summary"`; raises `ValueError("no usable frames")` if no frame has `quality.ok`. `POST /summary` (body: JSON array of SpinalStatus) → summary SpinalStatus, 422 if none usable.

Rules: only `quality.ok` frames. Each region metric = median across all frames that have it. Status re-classified from the median. Bones: x = median from `side_stance` frames, z = median from `front_stance` frames, y = 0 → one posed skeleton for the Hi3D render.

- [ ] **Step 1: Write the failing test**

`tests/test_summary.py`:
```python
import pytest
from fastapi.testclient import TestClient

from spine_service.app import create_app
from spine_service.contract import REGION_IDS, ModelInfo, Quality, Region, SpinalStatus
from spine_service.pipeline import Pipeline
from spine_service.summary import summarize

# Fixed rules so this test survives Task 12 recalibration.
TH = {
    "neck.forward_deg": {"normal": [0, 15], "watch": [15, 25]},
    "shoulders.height_diff_deg": {"normal": [0, 2], "watch": [2, 4]},
}


def frame(step, angles_by_region, ok=True, bones=None, ts=1):
    regions = [
        Region(id=r, angles=angles_by_region.get(r, {}), status="normal" if r in angles_by_region else "unknown",
               confidence=0.8 if r in angles_by_region else 0.0)
        for r in REGION_IDS
    ]
    return SpinalStatus(session_id="s", step=step, timestamp_ms=ts,
                        quality=Quality(ok=ok, confidence=0.8 if ok else 0.1, issues=[] if ok else ["x"]),
                        model=ModelInfo(name="m", version="v"), regions=regions, bones=bones or {})


def test_median_and_reclassify():
    frames = [
        frame("side_stance", {"neck": {"forward_deg": 10.0}}, bones={"L5": (2.0, 0, 0)}),
        frame("side_stance", {"neck": {"forward_deg": 30.0}}, bones={"L5": (4.0, 0, 0)}),
        frame("front_stance", {"shoulders": {"height_diff_deg": 3.0}}, bones={"L5": (0, 0, 6.0)}),
        frame("side_stance", {"neck": {"forward_deg": 99.0}}, ok=False),
    ]
    s = summarize(frames, TH)
    r = {x.id: x for x in s.regions}
    assert s.step == "summary"
    assert r["neck"].angles["forward_deg"] == pytest.approx(20.0)
    assert r["neck"].status == "watch"
    assert r["shoulders"].status == "watch"
    assert r["pelvis"].status == "unknown"
    assert s.bones["L5"] == pytest.approx((3.0, 0.0, 6.0))


def test_no_usable_frames():
    with pytest.raises(ValueError):
        summarize([frame("side_stance", {}, ok=False)], TH)


def test_summary_endpoint():
    app = create_app(Pipeline(lambda img: None, TH))
    c = TestClient(app)
    body = [frame("side_stance", {"neck": {"forward_deg": 5.0}}).model_dump(mode="json")]
    r = c.post("/summary", json=body)
    assert r.status_code == 200 and r.json()["step"] == "summary"
    bad = [frame("side_stance", {}, ok=False).model_dump(mode="json")]
    assert c.post("/summary", json=bad).status_code == 422
```

- [ ] **Step 2: Run, verify fail**

Run: `uv run pytest tests/test_summary.py -v` → FAIL (`ModuleNotFoundError`).

- [ ] **Step 3: Implement summary**

`spine_service/summary.py`:
```python
from collections import defaultdict
from statistics import median

from spine_service.contract import REGION_IDS, Quality, Region, SpinalStatus
from spine_service.status import Thresholds, region_status


def _median_bones(frames: list[SpinalStatus]) -> dict[str, tuple[float, float, float]]:
    side = [f.bones for f in frames if f.step == "side_stance" and f.bones]
    front = [f.bones for f in frames if f.step == "front_stance" and f.bones]
    names = set().union(*side, *front) if (side or front) else set()
    out = {}
    for n in sorted(names):
        xs = [b[n][0] for b in side if n in b]
        zs = [b[n][2] for b in front if n in b]
        out[n] = (round(median(xs), 2) if xs else 0.0, 0.0, round(median(zs), 2) if zs else 0.0)
    return out


def summarize(frames: list[SpinalStatus], thresholds: Thresholds) -> SpinalStatus:
    ok = [f for f in frames if f.quality.ok]
    if not ok:
        raise ValueError("no usable frames")
    values: dict[str, dict[str, list[float]]] = defaultdict(lambda: defaultdict(list))
    confs: dict[str, list[float]] = defaultdict(list)
    for f in ok:
        for r in f.regions:
            for m, v in r.angles.items():
                values[r.id][m].append(v)
            if r.angles:
                confs[r.id].append(r.confidence)
    regions = []
    for rid in REGION_IDS:
        angles = {m: round(median(vs), 2) for m, vs in values[rid].items()}
        regions.append(Region(
            id=rid, angles=angles, status=region_status(rid, angles, thresholds),
            confidence=round(median(confs[rid]), 3) if confs[rid] else 0.0,
        ))
    last = ok[-1]
    return SpinalStatus(
        session_id=last.session_id, step="summary", timestamp_ms=last.timestamp_ms,
        quality=Quality(ok=True, confidence=round(median(f.quality.confidence for f in ok), 3), issues=[]),
        model=last.model, regions=regions, bones=_median_bones(ok),
    )
```

- [ ] **Step 4: Add the route**

In `spine_service/app.py`, add imports at the top:
```python
from fastapi import HTTPException

from spine_service.contract import SpinalStatus
from spine_service.summary import summarize
```
and inside `create_app`, before `return app`:
```python
    @app.post("/summary", response_model=SpinalStatus)
    def summary(frames: list[SpinalStatus]):
        try:
            return summarize(frames, pipeline.thresholds)
        except ValueError as e:
            raise HTTPException(status_code=422, detail=str(e))
```

- [ ] **Step 5: Run all tests**

Run: `uv run pytest -v` → all PASS.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat: median summary for end-of-scan snapshot"
```

---

### Task 11: FPS benchmark (acceptance: 15+ updates/s)

**Files:**
- Create: `scripts/bench.py`

**Interfaces:**
- Consumes: `Pipeline`, `SpinePoseRunner`, `load_thresholds`, `DEFAULT_THRESHOLDS`.

- [ ] **Step 1: Write the benchmark**

`scripts/bench.py`:
```python
"""uv run python scripts/bench.py debug_side_raw.jpg [cuda|cpu]"""
import statistics
import sys
import time

import cv2

from spine_service.estimator import SpinePoseRunner
from spine_service.pipeline import Pipeline
from spine_service.status import DEFAULT_THRESHOLDS, load_thresholds

img = cv2.imread(sys.argv[1])
device = sys.argv[2] if len(sys.argv) > 2 else "cuda"
pipe = Pipeline(SpinePoseRunner(device=device), load_thresholds(DEFAULT_THRESHOLDS))
for _ in range(10):
    pipe.process(img, "bench", "side_stance", 0)
times = []
for _ in range(200):
    t = time.perf_counter()
    pipe.process(img, "bench", "side_stance", 0)
    times.append((time.perf_counter() - t) * 1000)
p50 = statistics.median(times)
p95 = sorted(times)[int(len(times) * 0.95)]
print(f"device={device} p50={p50:.1f}ms p95={p95:.1f}ms fps~{1000 / p50:.1f}")
print("PASS" if 1000 / p95 >= 15 else "FAIL: below 15 fps at p95")
```

- [ ] **Step 2: Grab a test image and run**

Save one raw webcam frame (no overlays) as `debug_side_raw.jpg` (e.g. `cv2.imwrite` from a 3-line script, or reuse a phone photo), then:
Run: `uv run python scripts/bench.py debug_side_raw.jpg cuda`
Expected: `PASS`. Measure with the browser/UI also running on the laptop before trusting it.

If FAIL, in order: (1) confirm CUDA provider active (Task 1 Step 1); (2) try a smaller SpinePose mode if the constructor offers one (check README) and update `MODEL_INFO`; (3) design-doc mitigation: run spine model only on still steps, and for `walking` let the UI use MediaPipe levels only.

- [ ] **Step 3: Log and commit**

Add a row to `docs/testing.md`: `| 2026-12-05 | FPS bench (bench.py, RTX 4060) | p50/p95/fps | <name> |`
```bash
git add -A && git commit -m "test: FPS benchmark script and result"
```

---

### Task 12: Calibrate thresholds + repeatability

**Files:**
- Create: `scripts/calibrate.py`
- Modify: `config/thresholds.json`, `docs/testing.md`

**Interfaces:**
- Consumes: recorded JSONL files (Task 8 recorder), `SpinalStatus`.

- [ ] **Step 1: Write the calibration report script**

`scripts/calibrate.py`:
```python
"""uv run python scripts/calibrate.py fixtures/calib_*.jsonl
Per metric: per-session medians across people + within-session noise."""
import sys
from collections import defaultdict
from statistics import median, pstdev

from spine_service.contract import SpinalStatus

vals: dict[str, dict[str, list[float]]] = defaultdict(lambda: defaultdict(list))
for path in sys.argv[1:]:
    with open(path, encoding="utf-8") as f:
        for line in f:
            s = SpinalStatus.model_validate_json(line)
            if not s.quality.ok:
                continue
            for r in s.regions:
                for m, v in r.angles.items():
                    vals[f"{r.id}.{m}"][s.session_id].append(v)

print(f"{'metric':30s} {'n':>3s} {'min':>7s} {'median':>7s} {'max':>7s} {'noise':>6s}  suggest normal_hi")
for metric, sessions in sorted(vals.items()):
    meds = [median(v) for v in sessions.values()]
    noise = median([pstdev(v) for v in sessions.values() if len(v) > 1] or [0.0])
    print(f"{metric:30s} {len(meds):3d} {min(meds):7.2f} {median(meds):7.2f} {max(meds):7.2f} {noise:6.2f}  "
          f"{max(meds) + 2 * noise:7.2f}")
```

- [ ] **Step 2: Record calibration scans**

For each teammate (session id = their name, two runs each for repeatability):
```bash
uv run python scripts/record_stream.py side_stance 100 fixtures/calib_allen_side_1.jsonl allen-1
uv run python scripts/record_stream.py front_stance 100 fixtures/calib_allen_front_1.jsonl allen-1
uv run python scripts/record_stream.py side_stance 100 fixtures/calib_allen_side_2.jsonl allen-2
uv run python scripts/record_stream.py front_stance 100 fixtures/calib_allen_front_2.jsonl allen-2
```
Repeat for every teammate available.

- [ ] **Step 3: Update thresholds**

Run: `uv run python scripts/calibrate.py fixtures/calib_*.jsonl`
For each metric in `config/thresholds.json`: set `normal = [0, suggested normal_hi]`; set `watch = [normal_hi, normal_hi + 10]` for curve/forward/tilt metrics and `[normal_hi, normal_hi + 2]` for level metrics (`*.lateral_deg`, `obliquity_deg`, `height_diff_deg`). Change `_note` to `"Calibrated 2026-12-05 on N team scans. Screening flags only."`

Run: `uv run pytest -v` → still all PASS (tests use their own rules except `test_front_shoulder_tilt_flags`, which needs a ~14° tilt to be `check`; if your new shoulder `watch` upper bound is ≥14, raise the test tilt so it stays above it).

- [ ] **Step 4: Repeatability (design doc acceptance test)**

Noise band per metric = `max(2 × noise, 2.0)` degrees from the calibrate output. For each person, compare `<name>-1` vs `<name>-2` medians (run calibrate on just those two files). Pass when every metric differs by less than its noise band. Log in `docs/testing.md`: `| 2026-12-05 | Repeatability, <name> twice | pass/fail per metric | Yiyi, Lihua |`

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: calibrated thresholds and repeatability log"
```

---

### Task 13: Integration with UI + team notes

**Files:**
- Create: `docs/contract-notes.md`, `README.md`

- [ ] **Step 1: Write contract notes for Manning and Zixuan**

`docs/contract-notes.md`:
```markdown
# SpinalStatus v1.0 — integration notes

Service: `uv run python -m spine_service.app` → http://127.0.0.1:8001
Schema: `contract/spinal_status.schema.json`. Sample streams: `fixtures/*.jsonl`.

## Live loop — WS /ws/infer
Send (text JSON): {"session_id": "...", "step": "<step>", "timestamp_ms": 0, "image_b64": "<JPEG base64>"}
Receive: one SpinalStatus JSON, or {"error": "..."}.
Send the next frame only after the reply arrives (one in flight).
Steps: front_stance, side_stance, back_stance, forward_bend, shoulder_abduction, walking. ("summary" is output-only.)

## Regions
Unmeasured region in a step → angles {}, status "unknown", confidence 0 → draw grey.
Quality fail → all regions unknown, bones {} → keep last pose.

## Bones (degrees, local rotations)
Spine: C1..C7, T1..T12, L1..L5. Parent chain: root → L5 → L4 → … → C1 → skull.
L5 is relative to world-up. Side view → x (+ = forward flexion). Front → z. Back → z (already mirrored).
shoulder_girdle, pelvis: z only (+ = image-right side higher). Not parents of L5.
If a direction looks mirrored in three.js, flip the sign on the UI side and tell Allen.

## End of scan — POST /summary
Body: JSON array of all SpinalStatus frames of the scan. Returns one SpinalStatus with step "summary"
(median angles, re-classified status, bones x from side_stance + z from front_stance). Use its bones to pose
the skeleton for the Hi3D render; send it to the snapshot backend.

## Thresholds
config/thresholds.json — single source, owner Allen. Screening flags only, no diagnosis wording.
```

- [ ] **Step 2: README**

`README.md`:
```markdown
# cuelab-spine

Local spine inference service for CueLab. Design: ../docs/design/cuelab-spine-design.pdf

    uv sync --python 3.11
    uv run pytest
    uv run python -m spine_service.app          # serve on 127.0.0.1:8001
    uv run python scripts/live_debug.py side_stance

Integration notes: docs/contract-notes.md. Test log: docs/testing.md.
```

- [ ] **Step 3: Joint test with Manning**

With the service running and Manning's UI pointed at `ws://127.0.0.1:8001/ws/infer`, run each of the 6 steps live. Pass: bones move, colours match the debug viewer, no `error` replies. Log in `docs/testing.md`.

- [ ] **Step 4: Tell the team what changed vs the design doc**

Ask Allen to update the doc's ADR rows: ADR-3 (SpinePose pretrained; DINOv3 deferred), add ADR-7 (no gait model; walking = level metrics only), list the step names, and the `summary` step + `/summary` endpoint.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "docs: integration notes and README"
```

---

## Out of scope for this plan

- DINOv3 fine-tune + benchmark (ADR-3 stretch).
- Gait model, knees/legs region.
- Snapshot backend, Hi3D MCP client, report templates (Zixuan's plan).
- Browser UI, MediaPipe gestures, three.js skeleton (Manning's plan).
