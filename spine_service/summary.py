from collections import defaultdict
from functools import cache
from statistics import median

from spine_service.angles import METRICS_BY_STEP
from spine_service.conditions import DEFAULT_RULES, Rules, assess, load_rules
from spine_service.contract import (MEASURE_STEPS, REGION_IDS, SCAN_STEPS, SIDE_BEND_STEPS, Quality, Region,
                                   SideBend, SpinalStatus)
from spine_service.status import Thresholds, region_status


def _median_bones(frames: list[SpinalStatus]) -> dict[str, tuple[float, float, float]]:
    side = [f.bones for f in frames if f.step == "side_stance" and f.bones]
    # Back-view rotations are already in the person's frame (bones.py flips them), so they pool with front.
    front = [f.bones for f in frames if f.step in ("front_stance", "back_stance") and f.bones]
    names = set().union(*side, *front) if (side or front) else set()
    out = {}
    for n in sorted(names):
        xs = [b[n][0] for b in side if n in b]
        zs = [b[n][2] for b in front if n in b]
        out[n] = (round(median(xs), 2) if xs else 0.0, 0.0, round(median(zs), 2) if zs else 0.0)
    return out


def _median_profile(frames: list[SpinalStatus]) -> list[tuple[float, float]] | None:
    profiles = [f.back_profile for f in frames if f.step == "back_stance" and f.back_profile]
    if not profiles:
        return None
    return [(round(median(p[i][0] for p in profiles), 3), round(median(p[i][1] for p in profiles), 3))
            for i in range(len(profiles[0]))]


def _side_bend(frames: list[SpinalStatus]) -> SideBend | None:
    """Median tilt per side; holds leaning the wrong way (or not at all) are left out."""
    left = [-f.side_bend_deg for f in frames if f.step == "side_bend_left" and f.side_bend_deg < 0]
    right = [f.side_bend_deg for f in frames if f.step == "side_bend_right" and f.side_bend_deg > 0]
    if not left and not right:
        return None
    l, r = (round(median(v), 2) if v else None for v in (left, right))
    return SideBend(left_deg=l, right_deg=r, difference_deg=round(abs(l - r), 2) if l is not None and r is not None else None)


def summarize(frames: list[SpinalStatus], thresholds: Thresholds, rules: Rules | None = None) -> SpinalStatus:
    if len({f.session_id for f in frames}) > 1:
        raise ValueError("mixed sessions")
    if len({(f.model.name, f.model.version) for f in frames}) > 1:
        raise ValueError("mixed models")
    if any(f.step not in MEASURE_STEPS for f in frames):
        raise ValueError("summary accepts measurement frames only")
    ok = [f for f in frames if f.quality.ok and any(r.angles and r.status != "unknown" for r in f.regions)]
    if not ok:
        raise ValueError("no usable frames")
    values: dict[str, dict[str, list[float]]] = defaultdict(lambda: defaultdict(list))
    confs: dict[str, list[float]] = defaultdict(list)
    for f in ok:
        for r in f.regions:
            if r.status == "unknown":
                continue
            for m, v in r.angles.items():
                metric = f"{r.id}.{m}"
                if metric not in thresholds or metric not in METRICS_BY_STEP[f.step]:
                    raise ValueError(f"unsupported metric for {f.step}: {metric}")
                if not 0 <= v <= 180:
                    raise ValueError(f"invalid measurement: {metric}")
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
    last = max(ok, key=lambda f: f.timestamp_ms)
    profile = _median_profile(ok)
    # Rib-hump readings come from the browser's outline check, valid even when the spine model lost the bend.
    humps = [f.trunk_rotation_deg for f in frames if f.step == "forward_bend" and f.trunk_rotation_deg is not None]
    hump = round(median(humps), 2) if humps else None
    # Side-bend holds carry no region metrics, so they count by their lean instead.
    bends = [f for f in frames if f.quality.ok and f.step in SIDE_BEND_STEPS and f.side_bend_deg is not None]
    side_bend = _side_bend(bends)
    done = {f.step for f in ok} | {f.step for f in bends}
    return SpinalStatus(
        session_id=last.session_id, step="summary", timestamp_ms=last.timestamp_ms,
        quality=Quality(ok=True, confidence=round(median(f.quality.confidence for f in ok), 3),
                        issues=[] if set(SCAN_STEPS) <= done else ["incomplete_scan"]),
        model=last.model, regions=regions, bones=_median_bones(ok), back_profile=profile, trunk_rotation_deg=hump,
        side_bend=side_bend,
        conditions=assess(regions, profile, hump, thresholds, rules or _default_rules(), side_bend),
    )


@cache
def _default_rules() -> Rules:
    return load_rules(DEFAULT_RULES)
