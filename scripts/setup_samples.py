"""Download public MMPose/COCO test images for model smoke tests, not calibration."""
import hashlib
import json
from pathlib import Path
from urllib.request import urlopen

SAMPLES = ["000000000785.jpg", "000000197388.jpg"]
BASE = "https://raw.githubusercontent.com/open-mmlab/mmpose/main/tests/data/coco/"


def main():
    root = Path(__file__).resolve().parents[1] / "artifacts/public-samples"
    root.mkdir(parents=True, exist_ok=True)
    manifest = []
    for name in SAMPLES:
        path = root / name
        with urlopen(BASE + name, timeout=60) as response:
            data = response.read()
        path.write_bytes(data)
        manifest.append({"file": name, "source": BASE + name,
                         "sha256": hashlib.sha256(data).hexdigest()})
        print(f"Downloaded {name}: {len(data)} bytes", flush=True)
    (root / "sources.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
