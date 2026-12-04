from collections import defaultdict
from statistics import median

from spine_service.angles import METRICS_BY_STEP
from spine_service.contract import MEASURE_STEPS, REGION_IDS, Quality, Region, SpinalStatus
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
    return SpinalStatus(
        session_id=last.session_id, step="summary", timestamp_ms=last.timestamp_ms,
        quality=Quality(ok=True, confidence=round(median(f.quality.confidence for f in ok), 3),
                        issues=[] if {f.step for f in ok} == set(MEASURE_STEPS) else ["incomplete_scan"]),
        model=last.model, regions=regions, bones=_median_bones(ok),
    )
