"""Back-view spine points -> sideways-curve screening estimate (C/S pattern, direction, apex, Cobb-style angle).

Seven surface-estimated points cannot give a radiographic Cobb angle; this is the same end-segment idea
applied to the camera estimate, so results are screening flags to confirm with an X-ray."""
import math
from dataclasses import dataclass

import numpy as np

from spine_service.contract import Curve, CurveApex
from spine_service.geometry import Point

NOISE_PCT = 1.5  # sideways offsets within this % of trunk length count as straight
PROFILE_POINTS = 7
_APEX: dict[int, CurveApex] = {1: "upper_back", 2: "upper_back", 3: "mid_back", 4: "lower_back", 5: "lower_back"}


@dataclass(frozen=True)
class CurveResult:
    pattern: str  # straight | c_curve | s_curve
    curves: list[Curve]
    angle_deg: float  # largest curve, 0 when straight


def back_profile(spine: list[Point]) -> list[tuple[float, float]]:
    """Back-view image points (neck -> hip) in the neck-to-hip frame: x = sideways offset toward the
    person's right, y = distance down; both % of trunk length. Removes whole-body lean and scale."""
    pts = np.asarray(spine, dtype=float)
    if pts.shape != (PROFILE_POINTS, 2) or not np.isfinite(pts).all():
        raise ValueError(f"need {PROFILE_POINTS} finite spine points")
    chord = pts[-1] - pts[0]
    length = float(np.linalg.norm(chord))
    if length < 1e-6:
        raise ValueError("collapsed spine")
    down = chord / length
    right = np.array([down[1], -down[0]])  # image x-right when the chord points down = person's right from behind
    rel = pts - pts[0]
    return [(round(float(r @ right) / length * 100, 3), round(float(r @ down) / length * 100, 3)) for r in rel]


def _tilts(profile) -> list[float]:
    p = np.asarray(profile, dtype=float)
    d = np.diff(p, axis=0)
    return [math.degrees(math.atan2(dx, dy)) for dx, dy in d]


def find_curves(profile: list[tuple[float, float]], noise_pct: float = NOISE_PCT) -> CurveResult:
    xs = [x for x, _ in profile]
    signs = [0] + [(1 if x > noise_pct else -1 if x < -noise_pct else 0) for x in xs[1:-1]] + [0]
    runs: list[list[int]] = []
    for i, s in enumerate(signs):
        if s and runs and signs[runs[-1][-1]] == s and runs[-1][-1] == i - 1:
            runs[-1].append(i)
        elif s:
            runs.append([i])
    apices = [max(run, key=lambda i: abs(xs[i])) for run in runs]
    tilts = _tilts(profile)
    curves = []
    for k, apex in enumerate(apices):
        s = signs[apex]
        upper_from = apices[k - 1] if k else 0
        lower_to = apices[k + 1] if k + 1 < len(apices) else len(tilts)
        above = max(range(upper_from, apex), key=lambda j: s * tilts[j])
        below = max(range(apex, lower_to), key=lambda j: -s * tilts[j])
        angle = s * tilts[above] - s * tilts[below]
        curves.append(Curve(apex=_APEX[apex], direction="right" if s > 0 else "left",
                            angle_deg=round(max(angle, 0.0), 2), apex_index=apex, end_segments=(above, below)))
    pattern = {0: "straight", 1: "c_curve"}.get(len(curves), "s_curve")
    return CurveResult(pattern=pattern, curves=curves, angle_deg=max((c.angle_deg for c in curves), default=0.0))
