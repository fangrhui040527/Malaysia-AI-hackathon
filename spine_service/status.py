import json
import math
from pathlib import Path

import numpy as np

from spine_service.angles import MIN_SPINE_POINTS
from spine_service.contract import Quality, Status, Step
from spine_service.keypoints import NamedKeypoints

DEFAULT_THRESHOLDS = Path(__file__).resolve().parents[1] / "config" / "thresholds.json"
MIN_KP_SCORE = 0.3
MIN_MEAN_SCORE = 0.5
GATE_BODY = ("shoulder_l", "shoulder_r", "hip_l", "hip_r")
_RANK = {"normal": 0, "watch": 1, "check": 2, "unknown": 3}
REQUIRED_METRICS = {"neck.forward_deg", "upper_back.kyphosis_deg", "upper_back.lateral_deg",
                    "lower_back.lordosis_deg", "lower_back.lateral_deg", "pelvis.tilt_deg",
                    "pelvis.obliquity_deg", "shoulders.height_diff_deg"}

Thresholds = dict[str, dict[str, list[float]]]


def load_thresholds(path) -> Thresholds:
    raw = json.loads(Path(path).read_text(encoding="utf-8"))
    if not isinstance(raw, dict):
        raise ValueError("threshold config must be an object")
    rules = {k: v for k, v in raw.items() if not k.startswith("_")}
    if not REQUIRED_METRICS <= rules.keys():
        raise ValueError("threshold config missing required metrics")
    for name, rule in rules.items():
        try:
            for band in ("normal", "watch"):
                lo, hi = rule[band]
                if not all(math.isfinite(v) for v in (lo, hi)) or not 0 <= lo <= hi <= 180:
                    raise ValueError("invalid interval")
            if rule["watch"][0] > rule["normal"][1] or rule["watch"][1] < rule["normal"][1]:
                raise ValueError("bands must join and watch must extend normal")
        except (TypeError, KeyError, ValueError) as exc:
            raise ValueError(f"invalid threshold rule: {name}") from exc
    return rules


def classify(value: float, rule: dict[str, list[float]]) -> Status:
    if not math.isfinite(value) or not 0 <= value <= 180:
        return "unknown"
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


def quality_gate(kp: NamedKeypoints, step: Step | None = None) -> Quality:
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
    if step == "side_stance" and max(kp.scores["ear_l"], kp.scores["ear_r"]) < MIN_KP_SCORE:
        issues.append("low_confidence:ear")
    # Side-view signs come from nose-vs-ear facing; an occluded nose could flip every sagittal rotation.
    if step == "side_stance" and kp.scores["nose"] < MIN_KP_SCORE:
        issues.append("low_confidence:nose")
    if mean < MIN_MEAN_SCORE:
        issues.append("low_mean_confidence")
    return Quality(ok=not issues, confidence=round(min(max(mean, 0.0), 1.0), 3), issues=issues)
