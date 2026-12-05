"""Shrink a Hi3D GLB into a small web model for the home-page section art.

The Hi3D export is a single textured mesh (~320k triangles, ~8 MB), far too
heavy for a 132 px card. This decimates it by vertex clustering, re-encodes the
texture smaller, and writes a plain glTF 2.0 binary three.js loads directly.

    .venv/Scripts/python.exe -m scripts.build_hero_model SRC.glb OUT.glb [--cell 0.006] [--tex 768]
"""
from __future__ import annotations

import argparse
import io
import json
import struct
from pathlib import Path

import numpy as np
from PIL import Image

_COMPONENT = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
_WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


def read_glb(path: Path) -> tuple[dict, bytes]:
    data = path.read_bytes()
    magic, version, _ = struct.unpack("<III", data[:12])
    if magic != 0x46546C67 or version != 2:
        raise ValueError(f"{path} is not a glTF 2.0 binary")
    jlen, _ = struct.unpack("<II", data[12:20])
    gltf = json.loads(data[20:20 + jlen])
    off = 20 + jlen
    blen, _ = struct.unpack("<II", data[off:off + 8])
    return gltf, data[off + 8:off + 8 + blen]


def accessor(gltf: dict, binary: bytes, idx: int) -> np.ndarray:
    acc = gltf["accessors"][idx]
    view = gltf["bufferViews"][acc["bufferView"]]
    dtype = np.dtype(_COMPONENT[acc["componentType"]])
    width = _WIDTH[acc["type"]]
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    stride = view.get("byteStride", 0) or dtype.itemsize * width
    raw = np.frombuffer(binary, dtype=np.uint8, count=stride * (acc["count"] - 1) + dtype.itemsize * width, offset=start)
    rows = np.lib.stride_tricks.as_strided(raw, shape=(acc["count"], dtype.itemsize * width), strides=(stride, 1))
    return np.ascontiguousarray(rows).view(dtype).reshape(acc["count"], width) if width > 1 else np.ascontiguousarray(rows).view(dtype).ravel()


def cluster(pos: np.ndarray, uv: np.ndarray, tri: np.ndarray, cell: float):
    """Vertex clustering: merge every vertex in a grid cell into its first member."""
    keys = np.floor((pos - pos.min(0)) / cell).astype(np.int64)
    _, first, inverse = np.unique(keys, axis=0, return_index=True, return_inverse=True)
    inverse = inverse.ravel()
    new_tri = inverse[tri]
    keep = (new_tri[:, 0] != new_tri[:, 1]) & (new_tri[:, 1] != new_tri[:, 2]) & (new_tri[:, 0] != new_tri[:, 2])
    new_tri = new_tri[keep]
    # Drop duplicate faces, keeping each survivor's original winding.
    _, unique_rows = np.unique(np.sort(new_tri, axis=1), axis=0, return_index=True)
    new_tri = new_tri[np.sort(unique_rows)]
    # Average positions per cell for a smoother surface; keep the first vertex's UV.
    sums = np.zeros((len(first), 3))
    np.add.at(sums, inverse, pos)
    counts = np.bincount(inverse, minlength=len(first))[:, None]
    return (sums / counts).astype(np.float32), uv[first].astype(np.float32), new_tri.astype(np.uint32)


def write_glb(path: Path, pos: np.ndarray, uv: np.ndarray, tri: np.ndarray, jpeg: bytes) -> None:
    index_type, index_dtype = (5123, np.uint16) if len(pos) < 65536 else (5125, np.uint32)
    chunks = [tri.astype(index_dtype).tobytes(), pos.tobytes(), uv.tobytes(), jpeg]
    views, blob = [], b""
    for i, c in enumerate(chunks):
        blob += b"\0" * (-len(blob) % 4)
        view = {"buffer": 0, "byteOffset": len(blob), "byteLength": len(c)}
        if i == 0:
            view["target"] = 34963
        elif i < 3:
            view["target"] = 34962
        views.append(view)
        blob += c
    blob += b"\0" * (-len(blob) % 4)
    gltf = {
        "asset": {"version": "2.0", "generator": "scripts/build_hero_model.py"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0, "name": "player"}],
        "meshes": [{"primitives": [{"attributes": {"POSITION": 1, "TEXCOORD_0": 2}, "indices": 0, "material": 0}]}],
        "materials": [{"pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicFactor": 0, "roughnessFactor": 1}}],
        "textures": [{"source": 0}],
        "images": [{"bufferView": 3, "mimeType": "image/jpeg"}],
        "accessors": [
            {"bufferView": 0, "componentType": index_type, "count": int(tri.size), "type": "SCALAR"},
            {"bufferView": 1, "componentType": 5126, "count": len(pos), "type": "VEC3",
             "min": pos.min(0).tolist(), "max": pos.max(0).tolist()},
            {"bufferView": 2, "componentType": 5126, "count": len(uv), "type": "VEC2"},
        ],
        "bufferViews": views,
        "buffers": [{"byteLength": len(blob)}],
    }
    js = json.dumps(gltf, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    out = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(blob))
    out += struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(blob), 0x004E4942) + blob
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(out)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("src", type=Path)
    ap.add_argument("out", type=Path)
    ap.add_argument("--cell", type=float, default=0.006, help="cluster size in model units")
    ap.add_argument("--tex", type=int, default=768, help="max texture edge in px")
    args = ap.parse_args()

    gltf, binary = read_glb(args.src)
    prim = gltf["meshes"][0]["primitives"][0]
    pos = accessor(gltf, binary, prim["attributes"]["POSITION"])
    uv = accessor(gltf, binary, prim["attributes"]["TEXCOORD_0"])
    tri = accessor(gltf, binary, prim["indices"]).reshape(-1, 3)
    node = gltf["nodes"][[n for n in range(len(gltf["nodes"])) if "mesh" in gltf["nodes"][n]][0]]
    if "matrix" in node or "rotation" in node or "scale" in node or "translation" in node:
        print("warning: source node transform is dropped:", {k: node[k] for k in node if k != "mesh"})

    img_view = gltf["bufferViews"][gltf["images"][0]["bufferView"]]
    start = img_view.get("byteOffset", 0)
    img = Image.open(io.BytesIO(binary[start:start + img_view["byteLength"]])).convert("RGB")
    img.thumbnail((args.tex, args.tex), Image.LANCZOS)
    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=82, optimize=True)

    p2, uv2, t2 = cluster(pos, uv, tri, args.cell)
    write_glb(args.out, p2, uv2, t2, buf.getvalue())
    print(f"{len(tri)} -> {len(t2)} triangles, {len(pos)} -> {len(p2)} vertices, "
          f"texture {img.size}, {args.out.stat().st_size / 1e6:.2f} MB -> {args.out}")


if __name__ == "__main__":
    main()
