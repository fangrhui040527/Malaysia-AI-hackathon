"""One-time network setup. Inference itself only reads the resulting local file."""
import hashlib
import json
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
REVISION = "ab98f8b467b9b9ca6e09467525d49a1b0c8fc9fa"
FILENAME = "spinepose-m_32xb256-10e_simspine-256x192.onnx"
URL = f"https://huggingface.co/dfki-av/spinepose/resolve/{REVISION}/{FILENAME}"


def main():
    dest = ROOT / "models" / FILENAME
    dest.parent.mkdir(parents=True, exist_ok=True)
    if not dest.exists():
        temporary = dest.with_suffix(".part")
        with urlopen(URL, timeout=120) as response, temporary.open("wb") as output:
            while chunk := response.read(1024 * 1024):
                output.write(chunk)
        import onnx
        onnx.checker.check_model(str(temporary))
        temporary.replace(dest)
    manifest = {"url": URL, "revision": REVISION, "file": FILENAME,
                "sha256": hashlib.sha256(dest.read_bytes()).hexdigest(),
                "bytes": dest.stat().st_size, "license": "CC-BY-NC-4.0"}
    (ROOT / "config").mkdir(exist_ok=True)
    (ROOT / "config/model.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(manifest, indent=2))


if __name__ == "__main__":
    main()
