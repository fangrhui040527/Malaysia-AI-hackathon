"""Download MediaPipe Pose files for /scan so it works without internet (venue Wi-Fi fallback).

Usage: python -m scripts.setup_scan_assets
Writes spine_service/static/scan/vendor/ (git-ignored). /scan uses it automatically when present.
"""
from pathlib import Path
from urllib.request import urlopen

VERSION = "0.10.14"  # keep in sync with MP_VERSION in static/scan/app.js
CDN = f"https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@{VERSION}"
FILES = {
    "vision_bundle.mjs": f"{CDN}/vision_bundle.mjs",
    "wasm/vision_wasm_internal.js": f"{CDN}/wasm/vision_wasm_internal.js",
    "wasm/vision_wasm_internal.wasm": f"{CDN}/wasm/vision_wasm_internal.wasm",
    "wasm/vision_wasm_nosimd_internal.js": f"{CDN}/wasm/vision_wasm_nosimd_internal.js",
    "wasm/vision_wasm_nosimd_internal.wasm": f"{CDN}/wasm/vision_wasm_nosimd_internal.wasm",
    "pose_landmarker_lite.task": "https://storage.googleapis.com/mediapipe-models/pose_landmarker/"
                                 "pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
}
OUT = Path(__file__).resolve().parents[1] / "spine_service/static/scan/vendor"


def main():
    for name, url in FILES.items():
        dest = OUT / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        with urlopen(url, timeout=60) as response:
            data = response.read()
        dest.write_bytes(data)
        print(f"{name}: {len(data):,} bytes")
    print("done ->", OUT)


if __name__ == "__main__":
    main()
