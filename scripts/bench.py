"""Real-model latency benchmark; includes geometry and JSON serialization."""
import argparse
import json
from pathlib import Path
import time
import cv2
import numpy as np

from spine_service.estimator import SpinePoseRunner
from spine_service.pipeline import Pipeline
from spine_service.status import DEFAULT_THRESHOLDS, load_thresholds


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("image", type=Path)
    parser.add_argument("--device", choices=["cuda", "cpu"], default="cuda")
    parser.add_argument("--frames", type=int, default=200)
    parser.add_argument("--output", type=Path, default=Path("artifacts/benchmark.json"))
    args = parser.parse_args()
    image = cv2.imread(str(args.image))
    if image is None or args.frames < 20: parser.error("need a readable image and at least 20 frames")
    runner = SpinePoseRunner(args.device)
    pipe = Pipeline(runner, load_thresholds(DEFAULT_THRESHOLDS))
    for i in range(10): pipe.process(image, "bench", "side_stance", i)
    times, good = [], 0
    for i in range(args.frames):
        start = time.perf_counter()
        status = pipe.process(image, "bench", "side_stance", i + 10)
        status.model_dump_json()
        times.append(1000 * (time.perf_counter() - start))
        good += status.quality.ok
    p50, p95 = np.percentile(times, [50, 95]).tolist()
    report = {"device": args.device, "providers": runner.providers, "frames": len(times),
              "quality_ok": good, "p50_ms": round(p50, 3), "p95_ms": round(p95, 3),
              "fps_at_p95": round(1000 / p95, 2), "pass": p95 <= 1000 / 15 and good > 0,
              "scope": "warm real-model inference + geometry + serialization; excludes browser render"}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=2))
    if not report["pass"]: parser.exit(1, "Benchmark acceptance failed\n")


if __name__ == "__main__":
    main()
