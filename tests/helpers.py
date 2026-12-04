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
