"""Test doubles shared by the history tests."""
import hashlib
import re

import numpy as np

from spine_service.contract import REGION_IDS, Condition, Curve, ModelInfo, Quality, Region, SpinalStatus


class WordEmbedder:
    """Deterministic bag-of-words vectors: texts sharing words are close. Stands in for the ONNX model."""
    dim = 64

    def embed(self, texts: list[str]) -> np.ndarray:
        out = np.zeros((len(texts), self.dim), dtype=np.float32)
        for row, text in enumerate(texts):
            for word in re.findall(r"[a-z]+", text.lower()):
                out[row, int(hashlib.md5(word.encode()).hexdigest(), 16) % self.dim] += 1
        norms = np.linalg.norm(out, axis=1, keepdims=True)
        return out / np.where(norms == 0, 1, norms)


def spine_summary(lateral=0.0, forward=10.0, scoliosis="low", angle=0.0, direction="right", ts=1000):
    """A summary SpinalStatus whose shape is set by `lateral` (sideways bend per thoracic bone, degrees)."""
    bones = {f"T{i}": (2.0, 0.0, lateral) for i in range(1, 13)} | {f"L{i}": (-3.0, 0.0, -lateral) for i in range(1, 6)}
    regions = [Region(id=r, angles={}, status="unknown", confidence=0.0) for r in REGION_IDS]
    regions[0] = Region(id="neck", angles={"forward_deg": forward}, status="normal", confidence=0.9)
    curves = [Curve(apex="upper_back", direction=direction, angle_deg=angle, apex_index=2, end_segments=(0, 4))] \
        if angle else []
    conditions = [Condition(id="scoliosis", level=scoliosis, angle_deg=angle,
                            pattern="c_curve" if angle else "straight", curves=curves,
                            evidence=[f"C-shaped curve bulging to the {direction}"] if angle else []),
                  Condition(id="forward_head", level="low", angle_deg=forward)]
    profile = [(0.0, 0.0), (lateral, 16.0), (lateral * 1.5, 33.0), (lateral, 50.0), (0.0, 66.0), (0.0, 83.0), (0.0, 100.0)]
    return SpinalStatus(session_id="scan-1", step="summary", timestamp_ms=ts,
                        quality=Quality(ok=True, confidence=0.9, issues=[]),
                        model=ModelInfo(name="spinepose-medium", version="v"), regions=regions, bones=bones,
                        back_profile=profile, trunk_rotation_deg=lateral / 2, conditions=conditions)
