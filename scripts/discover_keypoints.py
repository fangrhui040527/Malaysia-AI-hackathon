import argparse
from pathlib import Path
import cv2

from spine_service.estimator import SpinePoseRunner


def main():
    parser = argparse.ArgumentParser(description="Inspect verified model keypoints on a supplied person crop.")
    parser.add_argument("image", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--device", choices=["cuda", "cpu"], default="cuda")
    args = parser.parse_args()
    image = cv2.imread(str(args.image))
    if image is None: parser.error("could not read image")
    runner = SpinePoseRunner(args.device)
    result = runner(image)
    if result is None: parser.exit(1, "No person\n")
    keypoints, scores = result
    print("Providers:", runner.providers)
    for i, ((x, y), score) in enumerate(zip(keypoints, scores)):
        print(f"{i:2}: ({x:.1f}, {y:.1f}) score={score:.3f}")
        cv2.circle(image, (int(x), int(y)), 3, (0, 255, 0), -1)
        cv2.putText(image, str(i), (int(x) + 4, int(y)), cv2.FONT_HERSHEY_SIMPLEX, .4, (0, 0, 255), 1)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    if not cv2.imwrite(str(args.output), image): parser.exit(1, "Could not write overlay\n")


if __name__ == "__main__":
    main()
