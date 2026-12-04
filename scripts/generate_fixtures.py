"""Clearly synthetic keypoint replay data for UI/transport development, not model evidence."""
import json
import math
from pathlib import Path
import numpy as np

from spine_service.contract import MEASURE_STEPS, ModelInfo
from spine_service.keypoints import BODY_INDEX, SPINE_CHAIN
from spine_service.pipeline import Pipeline
from spine_service.status import DEFAULT_THRESHOLDS, load_thresholds


def synthetic_keypoints(index):
    keypoints = np.zeros((37, 2), dtype=np.float32)
    points = {"nose": (130, 50), "ear_l": (100 + index * .6, 60), "ear_r": (100 + index * .6, 60),
              "shoulder_l": (80, 100), "shoulder_r": (120, 100 + 8 * math.sin(index / 15)),
              "hip_l": (90, 300), "hip_r": (110, 300 + 3 * math.sin(index / 15)),
              "knee_l": (90, 400), "knee_r": (110, 400), "ankle_l": (90, 500), "ankle_r": (110, 500)}
    for name, point in points.items():
        keypoints[BODY_INDEX[name]] = point
    keypoints[SPINE_CHAIN] = [(100 + 8 * math.sin(i / 2 + index / 30), 100 + i * 200 / 6) for i in range(7)]
    return keypoints, np.full(37, .1 if 40 <= index < 45 else .9, dtype=np.float32)


def main():
    root = Path(__file__).resolve().parents[1] / "fixtures/synthetic"
    root.mkdir(parents=True, exist_ok=True)
    image = np.zeros((600, 400, 3), dtype=np.uint8)
    for step in MEASURE_STEPS:
        sequence = iter(range(100))
        pipe = Pipeline(lambda _: synthetic_keypoints(next(sequence)), load_thresholds(DEFAULT_THRESHOLDS),
                        model_info=ModelInfo(name="synthetic-keypoints", version="fixture-v1"))
        with (root / f"{step}.jsonl").open("w", encoding="utf-8") as stream:
            for i in range(100):
                stream.write(pipe.process(image, "synthetic-demo", step, i * 67).model_dump_json() + "\n")
    (root / "manifest.json").write_text(json.dumps({"source": "deterministic synthetic keypoints",
        "purpose": "UI replay and transport only; not measured people or model accuracy evidence",
        "frames_per_step": 100, "playback_fps": 15, "quality_loss_frames": [40, 41, 42, 43, 44]}, indent=2), encoding="utf-8")
    print(f"Wrote 6 x 100 synthetic frames to {root}")


if __name__ == "__main__":
    main()
