"""One-time network setup for report search: the all-MiniLM-L6-v2 sentence embedder (ONNX, ~90 MB, Apache-2.0).
Search and coach memory then run locally from models/embedder/; no report text leaves this machine for search."""
import hashlib
import json
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
REPO = "sentence-transformers/all-MiniLM-L6-v2"
REVISION = "1110a243fdf4706b3f48f1d95db1a4f5529b4d41"
FILES = {"onnx/model.onnx": "model.onnx", "tokenizer.json": "tokenizer.json"}


def main():
    dest = ROOT / "models" / "embedder"
    dest.mkdir(parents=True, exist_ok=True)
    manifest = {"repo": REPO, "revision": REVISION, "license": "Apache-2.0", "files": {}}
    for remote, local in FILES.items():
        path = dest / local
        if not path.exists():
            temporary = path.with_suffix(path.suffix + ".part")
            with urlopen(f"https://huggingface.co/{REPO}/resolve/{REVISION}/{remote}", timeout=120) as response, \
                    temporary.open("wb") as output:
                while chunk := response.read(1024 * 1024):
                    output.write(chunk)
            temporary.replace(path)
        manifest["files"][local] = {"sha256": hashlib.sha256(path.read_bytes()).hexdigest(), "bytes": path.stat().st_size}
    (ROOT / "config/embedder.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(manifest, indent=2))


if __name__ == "__main__":
    main()
