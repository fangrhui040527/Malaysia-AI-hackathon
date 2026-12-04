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
    if step not in {"side_stance", "front_stance", "back_stance"}:
        return {}
    n = len(SPINE_BONES)
    pts = resample_chain(spine, n + 1)  # top -> bottom; segment i = bone i
    absolute = [angle_from_vertical(pts[i], pts[i + 1]) for i in range(n)]
    rot: dict[str, Rot] = {}
    for i in range(n - 1, -1, -1):  # bottom-up: L5 relative to world-up, rest to parent below
        parent = absolute[i + 1] if i < n - 1 else 0.0
        rot[SPINE_BONES[i]] = _axis(absolute[i] - parent, step, facing)
    return rot


def girdle_bones(kp: NamedKeypoints, step: Step) -> dict[str, Rot]:
    if step == "side_stance":
        tilt = angle_from_vertical(kp.spine[-2], kp.spine[-1]) * facing_sign(kp)
        return {"pelvis": (round(tilt, 2), 0.0, 0.0)}
    if step not in GIRDLE_STEPS:
        return {}
    sign = -1.0 if step == "back_stance" else 1.0
    sh = signed_level_deg(kp.points["shoulder_l"], kp.points["shoulder_r"]) * sign
    out = {"shoulder_girdle": (0.0, 0.0, round(sh, 2))}
    if step in {"front_stance", "back_stance", "walking"}:
        hp = signed_level_deg(kp.points["hip_l"], kp.points["hip_r"]) * sign
        out["pelvis"] = (0.0, 0.0, round(hp, 2))
    return out


def facing_sign(kp: NamedKeypoints) -> float:
    return 1.0 if kp.points["nose"][0] >= pick_side(kp, "ear")[0] else -1.0


def skull_bone(kp: NamedKeypoints, step: Step) -> dict[str, Rot]:
    if step != "side_stance":
        return {}
    head = angle_from_vertical(pick_side(kp, "ear"), kp.spine[0])
    parent = angle_from_vertical(kp.spine[0], kp.spine[1])
    return {"skull": (round((head - parent) * facing_sign(kp), 2), 0.0, 0.0)}
