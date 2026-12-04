"""Local webcam status viewer. Camera frames stay in memory; q exits."""
import argparse
import time
import cv2
from spine_service.contract import MEASURE_STEPS
from spine_service.estimator import SpinePoseRunner
from spine_service.pipeline import Pipeline
from spine_service.status import DEFAULT_THRESHOLDS, load_thresholds


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("step", choices=MEASURE_STEPS, default="side_stance", nargs="?")
    parser.add_argument("--camera", type=int, default=0)
    args = parser.parse_args()
    pipe = Pipeline(SpinePoseRunner(), load_thresholds(DEFAULT_THRESHOLDS))
    cap = cv2.VideoCapture(args.camera)
    if not cap.isOpened(): parser.exit(1, "Camera unavailable\n")
    try:
        while True:
            ok, image = cap.read()
            if not ok: parser.exit(1, "Camera read failed\n")
            start = time.perf_counter()
            status = pipe.process(image, "debug", args.step, time.time_ns() // 1_000_000)
            for i, region in enumerate(status.regions):
                cv2.putText(image, f"{region.id}: {region.status} {region.angles}", (10, 25 + i * 25),
                            cv2.FONT_HERSHEY_SIMPLEX, .5, (255, 255, 255), 1)
            cv2.putText(image, f"{1000*(time.perf_counter()-start):.1f}ms {status.quality.issues}",
                        (10, image.shape[0] - 15), cv2.FONT_HERSHEY_SIMPLEX, .5, (0, 255, 255), 1)
            cv2.imshow("CueLab local debug", image)
            if cv2.waitKey(1) & 255 == ord("q"): break
    finally:
        cap.release()
        cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
