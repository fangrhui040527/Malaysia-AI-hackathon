"""image -> SpinalStatus. Estimator is injected so tests never load the model."""
from typing import Callable
from threading import RLock

import numpy as np

from spine_service.angles import compute_angles, region_confidence
from spine_service.bones import facing_sign, girdle_bones, skull_bone, spine_bone_rotations
from spine_service.contract import (MEASURE_STEPS, REGION_IDS, SIDE_BEND_STEPS, ModelInfo, Quality, Region,
                                   SpinalStatus, Step)
from spine_service.geometry import angle_from_vertical
from spine_service.keypoints import to_named
from spine_service.scoliosis import back_profile
from spine_service.smoother import AngleSmoother
from spine_service.status import Thresholds, quality_gate, region_status

MODEL_INFO = ModelInfo(name="spinepose-medium", version="simspine-v2-ab98f8b")
Estimator = Callable[[np.ndarray], "tuple[np.ndarray, np.ndarray] | None"]


class Pipeline:
    def __init__(self, estimator: Estimator, thresholds: Thresholds, smoother: AngleSmoother | None = None,
                 model_info: ModelInfo | None = None, inference_lock=None):
        self.estimator = estimator
        self.thresholds = thresholds
        self.smoother = smoother or AngleSmoother()
        self.model_info = model_info or MODEL_INFO
        self._lock = inference_lock or RLock()

    def fork(self):
        """Connection-local smoothing, shared serialized estimator."""
        return Pipeline(self.estimator, self.thresholds, model_info=self.model_info, inference_lock=self._lock)

    def _unknown(self, session_id: str, step: Step, ts: int, quality: Quality) -> SpinalStatus:
        self.smoother.reset(session_id)
        return SpinalStatus(
            session_id=session_id, step=step, timestamp_ms=ts, quality=quality, model=self.model_info,
            regions=[Region(id=r, angles={}, status="unknown", confidence=0.0) for r in REGION_IDS],
            bones={},
        )

    def process(self, image_bgr: np.ndarray, session_id: str, step: Step, timestamp_ms: int,
                trunk_rotation_deg: float | None = None) -> SpinalStatus:
        if step not in MEASURE_STEPS:
            raise ValueError("invalid measurement step")
        with self._lock:
            status = self._process(image_bgr, session_id, step, timestamp_ms)
        # The browser measures the rib hump from its own body outline, so it stands apart from spine quality.
        if step == "forward_bend" and trunk_rotation_deg is not None:
            status.trunk_rotation_deg = round(trunk_rotation_deg, 2)
        return status

    def _process(self, image_bgr, session_id, step, timestamp_ms):
        raw = self.estimator(image_bgr)
        if raw is None:
            return self._unknown(session_id, step, timestamp_ms, Quality(ok=False, confidence=0.0, issues=["no_person"]))
        try:
            kp = to_named(*raw)
        except ValueError:
            return self._unknown(session_id, step, timestamp_ms,
                Quality(ok=False, confidence=0, issues=["invalid_keypoints"]))
        quality = quality_gate(kp, step)
        if not quality.ok:
            return self._unknown(session_id, step, timestamp_ms, quality)

        try:
            angles = compute_angles(kp, step)
            bones = spine_bone_rotations(kp.spine, step, facing_sign(kp)) | girdle_bones(kp, step) | skull_bone(kp, step)
            profile = back_profile(kp.spine) if step == "back_stance" else None
            # Seen from behind, image right is the person's right: neck right of the hips = bending right.
            side_bend = round(angle_from_vertical(kp.spine[0], kp.spine[-1]), 2) if step in SIDE_BEND_STEPS else None
        except ValueError:
            return self._unknown(session_id, step, timestamp_ms,
                Quality(ok=False, confidence=quality.confidence, issues=["invalid_geometry"]))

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
                confidence=round(region_confidence(kp, r, step), 3) if angles_s[r] else 0.0,
            )
            for r in REGION_IDS
        ]
        return SpinalStatus(
            session_id=session_id, step=step, timestamp_ms=timestamp_ms, quality=quality, model=self.model_info,
            regions=regions, bones={b: tuple(v) for b, v in bones_s.items()}, back_profile=profile,
            side_bend_deg=side_bend,
        )
