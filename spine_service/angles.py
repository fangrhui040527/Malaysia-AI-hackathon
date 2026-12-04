"""Step + keypoints -> region angles. Screening proxies, not clinical angles."""
from spine_service.contract import MEASURE_STEPS, REGION_IDS, RegionId, Step
from spine_service.geometry import angle_from_horizontal, angle_from_vertical, bend_deg
from spine_service.keypoints import NamedKeypoints, pick_side

MIN_SPINE_POINTS = 5

SIDE_STEPS = {"side_stance"}
FRONTAL_STEPS = {"front_stance", "back_stance"}
SHOULDER_STEPS = {"front_stance", "back_stance", "forward_bend", "shoulder_abduction", "walking"}
PELVIS_LEVEL_STEPS = {"front_stance", "back_stance", "walking"}

# Shared protocol applicability for live measurements and uploaded scan summaries.
METRICS_BY_STEP = {
    step: (set(["neck.forward_deg", "upper_back.kyphosis_deg", "lower_back.lordosis_deg", "pelvis.tilt_deg"])
           if step in SIDE_STEPS else set())
          | ({"upper_back.lateral_deg", "lower_back.lateral_deg"} if step in FRONTAL_STEPS else set())
          | ({"shoulders.height_diff_deg"} if step in SHOULDER_STEPS else set())
          | ({"pelvis.obliquity_deg"} if step in PELVIS_LEVEL_STEPS else set())
    for step in MEASURE_STEPS
}


def _halves(spine):
    mid = len(spine) // 2
    return spine[: mid + 1], spine[mid:]


def compute_angles(kp: NamedKeypoints, step: Step) -> dict[RegionId, dict[str, float]]:
    if step not in MEASURE_STEPS:
        raise ValueError("invalid measurement step")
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


def region_confidence(kp: NamedKeypoints, region: RegionId, step: Step | None = None) -> float:
    upper_n = len(kp.spine) // 2 + 1
    s = kp.scores
    used = {
        "neck": [max(s["ear_l"], s["ear_r"]), kp.spine_scores[0]],
        "upper_back": kp.spine_scores[:upper_n],
        "lower_back": kp.spine_scores[upper_n - 1:],
        "pelvis": kp.spine_scores[-2:] if step == "side_stance" else [s["hip_l"], s["hip_r"]],
        "shoulders": [s["shoulder_l"], s["shoulder_r"]],
    }[region]
    return float(min(used))
