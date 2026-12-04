"""Offline SpinePose 2.1 adapter for one person crop supplied by the client.

Verified metadata: 37 keypoints; neck-to-hip chain [18,30,29,28,27,26,19].
The upstream SPINE_IDS runs hip-to-head; 35/36 are excluded neck/head points.
"""
from pathlib import Path

import numpy as np

DEFAULT_MODEL = Path(__file__).resolve().parents[1] / "models/spinepose-m_32xb256-10e_simspine-256x192.onnx"


def select_person(kpts: np.ndarray, scores: np.ndarray):
    kpts, scores = np.asarray(kpts, dtype=np.float32), np.asarray(scores, dtype=np.float32)
    if kpts.shape == (0, 37, 2) and scores.shape == (0, 37):
        return None
    if kpts.shape == (37, 2) and scores.shape == (37,):
        kpts, scores = kpts[None], scores[None]
    if kpts.ndim != 3 or kpts.shape[1:] != (37, 2) or scores.shape != kpts.shape[:2]:
        raise ValueError("expected keypoints [N,37,2] and scores [N,37]")
    if not np.isfinite(kpts).all() or not np.isfinite(scores).all():
        raise ValueError("nonfinite model output")
    best = int(np.argmax(scores.mean(axis=1)))
    # SimCC peaks are not probabilities (real V2 peaks can exceed one).
    # Preserve the project's bounded quality-score contract; no probability claim.
    return kpts[best], np.clip(scores[best], 0, 1)


class SpinePoseRunner:
    def __init__(self, device: str = "cuda", model_path: Path | str = DEFAULT_MODEL):
        path = Path(model_path).resolve()
        if not path.is_file():
            raise FileNotFoundError("Missing local checkpoint. Run python -m scripts.setup_model first.")
        if device not in {"cuda", "cpu"}:
            raise ValueError("device must be cuda or cpu")
        import onnxruntime as ort
        if device == "cuda":
            ort.preload_dlls(directory="")
            if "CUDAExecutionProvider" not in ort.get_available_providers():
                raise RuntimeError("CUDA unavailable; install GPU dependencies or explicitly select cpu")
        # Client already detects and crops one person; skip a redundant detector.
        from spinepose.tools.pose_estimation import RTMPose
        self._model = RTMPose(str(path), model_input_size=(192, 256),
                              hardware_acceleration=device == "cuda")
        self.providers = self._model.session.get_providers()
        if device == "cuda" and "CUDAExecutionProvider" not in self.providers:
            raise RuntimeError("CUDA session failed; refusing silent CPU fallback")
        self.device = device

    def __call__(self, image_bgr: np.ndarray):
        if (not isinstance(image_bgr, np.ndarray) or image_bgr.ndim != 3
                or image_bgr.shape[2] != 3 or min(image_bgr.shape[:2]) < 2
                or image_bgr.dtype != np.uint8):
            raise ValueError("expected a nonempty uint8 BGR person crop")
        return select_person(*self._model(image_bgr))
