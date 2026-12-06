"""Summary measurements -> named screening conditions with a low / possible / likely level.

Camera estimates only: a level is a prompt to see a clinician, never a diagnosis."""
import json
import math
from pathlib import Path

from spine_service.contract import CONDITION_IDS, Condition, Level, Region, SideBend
from spine_service.scoliosis import find_curves
from spine_service.status import Thresholds, classify

DEFAULT_RULES = Path(__file__).resolve().parents[1] / "config" / "conditions.json"
_LEVEL: dict[str, Level] = {"normal": "low", "watch": "possible", "check": "likely", "unknown": "unknown"}
_RANK = {"unknown": -1, "low": 0, "possible": 1, "likely": 2}
_APEX_NAMES = {"upper_back": "upper back", "mid_back": "mid back", "lower_back": "lower back"}
_PATTERN_NAMES = {"c_curve": "C-shaped", "s_curve": "S-shaped"}
# Side-view conditions read straight from the existing region bands.
_BANDED = {"kyphosis": "upper_back.kyphosis_deg", "hyperlordosis": "lower_back.lordosis_deg",
           "forward_head": "neck.forward_deg", "pelvic_tilt": "pelvis.tilt_deg"}

Rules = dict


def load_rules(path) -> Rules:
    raw = json.loads(Path(path).read_text(encoding="utf-8"))
    try:
        sc, fb, sb, noise = raw["scoliosis"], raw["flat_back"], raw["side_bend"], raw["noise_pct"]
        values = [sc["possible_deg"], sc["likely_deg"], sc["trunk_rotation_possible_deg"], fb["below_deg"],
                  sb["possible_deg"], sb["likely_deg"], noise]
        if not all(isinstance(v, (int, float)) and math.isfinite(v) and 0 <= v <= 90 for v in values):
            raise ValueError("cut-offs must be numbers between 0 and 90")
        if sc["possible_deg"] >= sc["likely_deg"] or sb["possible_deg"] >= sb["likely_deg"]:
            raise ValueError("possible must be below likely")
    except (TypeError, KeyError) as exc:
        raise ValueError("invalid condition rules") from exc
    return {k: v for k, v in raw.items() if not k.startswith("_")}


def _metric(regions: list[Region], name: str) -> float | None:
    rid, m = name.split(".")
    return next((r.angles[m] for r in regions if r.id == rid and m in r.angles), None)


def _banded(cid, regions, thresholds) -> Condition:
    name = _BANDED[cid]
    value = _metric(regions, name)
    if value is None or name not in thresholds:
        return Condition(id=cid, level="unknown", angle_deg=value)
    return Condition(id=cid, level=_LEVEL[classify(value, thresholds[name])], angle_deg=value)


def _flat_back(regions, rules) -> Condition:
    value = _metric(regions, "lower_back.lordosis_deg")
    if value is None:
        return Condition(id="flat_back", level="unknown")
    return Condition(id="flat_back", level="possible" if value < rules["flat_back"]["below_deg"] else "low",
                     angle_deg=value)


def _uneven_side_bend(side_bend: SideBend | None, rules) -> Condition:
    if side_bend is None or side_bend.difference_deg is None:
        return Condition(id="uneven_side_bend", level="unknown")
    sb, diff = rules["side_bend"], side_bend.difference_deg
    level: Level = "likely" if diff > sb["likely_deg"] else "possible" if diff >= sb["possible_deg"] else "low"
    return Condition(id="uneven_side_bend", level=level, angle_deg=diff,
                     evidence=[f"Bends {side_bend.left_deg:.0f}° to the left and {side_bend.right_deg:.0f}° to the right."])


def _scoliosis(regions, profile, trunk_rotation, thresholds, rules) -> Condition:
    sc = rules["scoliosis"]
    level: Level = "unknown"
    angle = pattern = None
    curves, evidence = [], []
    if profile is not None:
        result = find_curves(profile, rules["noise_pct"])
        angle, pattern, curves = result.angle_deg, result.pattern, result.curves
        level = "likely" if angle > sc["likely_deg"] else "possible" if angle >= sc["possible_deg"] else "low"
        if not curves:
            evidence.append("No clear sideways curve seen from behind.")
        for c in curves:
            shape = _PATTERN_NAMES[pattern]
            evidence.append(f"{shape} curve bulging to the {c.direction}, centred on the {_APEX_NAMES[c.apex]}: "
                            f"about {c.angle_deg:.0f}°.")
    if trunk_rotation is not None:
        side = "right" if trunk_rotation > 0 else "left"
        hump = abs(trunk_rotation) >= sc["trunk_rotation_possible_deg"]
        evidence.append(f"When bending forward, one side of the back sat higher (about {abs(trunk_rotation):.1f}°, "
                        f"{side} side higher)." if abs(trunk_rotation) >= 1 else
                        f"When bending forward, both sides of the back sat about level ({abs(trunk_rotation):.1f}°).")
        floor: Level = "possible" if hump else "low"
        if _RANK[floor] > _RANK[level]:
            level = floor
    for name, words in (("shoulders.height_diff_deg", "One shoulder sits higher"),
                        ("pelvis.obliquity_deg", "One hip sits higher")):
        value = _metric(regions, name)
        if value is not None and name in thresholds and classify(value, thresholds[name]) != "normal":
            evidence.append(f"{words} ({value:.1f}°).")
    return Condition(id="scoliosis", level=level, angle_deg=angle, pattern=pattern, curves=curves, evidence=evidence)


def assess(regions: list[Region], profile, trunk_rotation: float | None,
           thresholds: Thresholds, rules: Rules, side_bend: SideBend | None = None) -> list[Condition]:
    uneven = _uneven_side_bend(side_bend, rules)
    scoliosis = _scoliosis(regions, profile, trunk_rotation, thresholds, rules)
    if uneven.level in ("possible", "likely"):  # a hint only: uneven bending can also come from tight muscles
        scoliosis.evidence.append(f"Bends unevenly to the sides ({uneven.angle_deg:.0f}° difference).")
    out = {"scoliosis": scoliosis, "uneven_side_bend": uneven, "flat_back": _flat_back(regions, rules)}
    out |= {cid: _banded(cid, regions, thresholds) for cid in _BANDED}
    return [out[cid] for cid in CONDITION_IDS]
