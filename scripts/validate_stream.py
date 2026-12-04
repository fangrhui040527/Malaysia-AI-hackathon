import argparse
import json
from spine_service.streams import expand_paths, validate_stream


def main():
    parser = argparse.ArgumentParser(description="Validate JSONL contract streams; expands Windows globs.")
    parser.add_argument("paths", nargs="+")
    parser.add_argument("--minimum-frames", type=int, default=100)
    args = parser.parse_args()
    try:
        for path in expand_paths(args.paths):
            print(path, json.dumps(validate_stream(path, args.minimum_frames)))
    except ValueError as exc:
        parser.exit(1, f"FAIL: {exc}\n")


if __name__ == "__main__":
    main()
