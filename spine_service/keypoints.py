"""SpinePose 2.1 metadata map, verified against its metainfo and skeleton links."""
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
SPINE_CHAIN: list[int] = [18, 30, 29, 28, 27, 26, 19]  # neck -> hip; exclude head/neck_02/03


@dataclass(frozen=True)
class NamedKeypoints:
    points: dict[str, Point]
    scores: dict[str, float]
    spine: list[Point]
    spine_scores: list[float]


def to_named(kpts: np.ndarray, scores: np.ndarray) -> NamedKeypoints:
    kpts, scores = np.asarray(kpts, dtype=float), np.asarray(scores, dtype=float)
    if kpts.shape != (NUM_KEYPOINTS, 2) or scores.shape != (NUM_KEYPOINTS,):
        raise ValueError(f"expected ({NUM_KEYPOINTS},2) keypoints and ({NUM_KEYPOINTS},) scores")
    if not np.isfinite(kpts).all() or not np.isfinite(scores).all() or np.any((scores < 0) | (scores > 1)):
        raise ValueError("keypoints must be finite and confidence within [0,1]")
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
