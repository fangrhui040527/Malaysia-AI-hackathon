import argparse
import json
from spine_service.streams import calibration_report, compare_repeats, expand_paths, read_stream


def main():
    parser = argparse.ArgumentParser(description="Descriptive demo statistics; never automatically calibrates screening thresholds.")
    parser.add_argument("paths", nargs="+")
    parser.add_argument("--compare", help="Compare one first-run stream with this second-run stream")
    args = parser.parse_args()
    try:
        frames = [frame for path in expand_paths(args.paths) for frame in read_stream(path)]
        report = compare_repeats(frames, list(read_stream(args.compare))) if args.compare else calibration_report(frames)
        print(json.dumps(report, indent=2))
        if args.compare and not all(row["pass"] for row in report.values()):
            parser.exit(1, "Repeatability failed\n")
    except ValueError as exc:
        parser.exit(1, f"FAIL: {exc}\n")


if __name__ == "__main__":
    main()
