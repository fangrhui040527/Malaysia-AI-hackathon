"""Public-image robustness/CPU-CUDA parity checks; no ground-truth accuracy claim."""
import json
from pathlib import Path
import cv2
import numpy as np
from spine_service.estimator import SpinePoseRunner
from spine_service.pipeline import Pipeline
from spine_service.status import DEFAULT_THRESHOLDS, load_thresholds


def main():
    root = Path(__file__).resolve().parents[1]
    sample = cv2.imread(str(root / "artifacts/public-samples/000000000785.jpg"))
    group = cv2.imread(str(root / "artifacts/public-samples/000000197388.jpg"))
    if sample is None or group is None:
        raise SystemExit("Run python -m scripts.setup_samples first")
    variants = {"public_single": sample, "public_person_crop": sample[35:400, 275:510],
                "public_group_person_crop": group[80:350, 175:375], "mirrored": cv2.flip(sample, 1),
                "darkened": (sample * .05).astype(np.uint8), "blurred": cv2.GaussianBlur(sample, (61,61), 0),
                "black": np.zeros_like(sample), "white": np.full_like(sample, 255),
                "random_noise": np.random.default_rng(42).integers(0,256,sample.shape,dtype=np.uint8)}
    gpu = SpinePoseRunner("cuda")
    pipe = Pipeline(gpu, load_thresholds(DEFAULT_THRESHOLDS))
    outputs = {}
    for name, image in variants.items():
        status = pipe.process(image, name, "side_stance", 0)
        outputs[name] = status.model_dump(mode="json")
        if name in {"black", "white", "random_noise"}:
            assert not status.quality.ok and not status.bones
            assert all(r.status == "unknown" for r in status.regions)
    assert outputs["public_single"]["quality"]["ok"]
    cpu_points, cpu_scores = SpinePoseRunner("cpu")(sample)
    gpu_points, gpu_scores = gpu(sample)
    point_diff = float(np.max(np.abs(cpu_points - gpu_points)))
    score_diff = float(np.max(np.abs(cpu_scores - gpu_scores)))
    assert point_diff < .5 and score_diff < .05, "CPU/GPU output mismatch"
    report = {"scope": "public-image behavior and provider parity, not clinical/keypoint accuracy",
              "cases": len(outputs), "providers": gpu.providers, "cpu_gpu_max_coordinate_diff_px": point_diff,
              "cpu_gpu_max_score_diff": score_diff, "pass": True, "outputs": outputs}
    dest = root / "artifacts/real-model-check.json"
    dest.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps({k:v for k,v in report.items() if k != "outputs"}, indent=2))


if __name__ == "__main__":
    main()
