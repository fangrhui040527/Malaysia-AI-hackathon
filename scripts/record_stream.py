"""Record inference JSON only; input is an image, video or local camera index."""
import argparse
from pathlib import Path
import time
import cv2

from spine_service.contract import MEASURE_STEPS
from spine_service.estimator import SpinePoseRunner
from spine_service.pipeline import Pipeline
from spine_service.status import DEFAULT_THRESHOLDS, load_thresholds


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("step", choices=MEASURE_STEPS)
    parser.add_argument("count", type=int)
    parser.add_argument("output", type=Path)
    parser.add_argument("--session", default="local-scan")
    parser.add_argument("--source", default="0")
    parser.add_argument("--device", choices=["cuda", "cpu"], default="cuda")
    args = parser.parse_args()
    if args.count < 1: parser.error("count must be positive")
    still = None if args.source.isdigit() else cv2.imread(args.source) if Path(args.source).suffix.lower() in {".jpg", ".jpeg", ".png"} else None
    cap = None if still is not None else cv2.VideoCapture(int(args.source) if args.source.isdigit() else args.source)
    pipe = Pipeline(SpinePoseRunner(args.device), load_thresholds(DEFAULT_THRESHOLDS))
    args.output.parent.mkdir(parents=True, exist_ok=True)
    written = 0
    try:
        with args.output.open("x", encoding="utf-8") as stream:
            for _ in range(args.count):
                ok, image = (True, still) if still is not None else cap.read()
                if not ok: break
                status = pipe.process(image, args.session, args.step, time.time_ns() // 1_000_000)
                stream.write(status.model_dump_json() + "\n")
                written += 1
    finally:
        if cap is not None: cap.release()
    print(f"Wrote {written}/{args.count} frames: {args.output}")
    if written != args.count: parser.exit(1, "Input ended before requested count\n")


if __name__ == "__main__":
    main()
