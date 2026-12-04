"""Check the shipped WebGL asset without external tools or mesh downloads."""
import json
from pathlib import Path
import re
import struct

import pytest

STATIC = Path(__file__).resolve().parents[1] / "spine_service/static/body"
MODEL = STATIC / "models/skeleton.glb"


def contract_ids():
    source = (STATIC / "contract.js").read_text(encoding="utf-8")

    def literals(name):
        body = re.search(rf"const {name}\s*=\s*\[(.*?)\];", source, re.S).group(1)
        return re.findall(r'"(\w+)"', body)

    return set(literals("SPINE_IDS") + literals("BONE_IDS")) | {
        f"{bone}_{side}" for bone in literals("PAIRED") for side in ("L", "R")
    }


@pytest.mark.skipif(not MODEL.exists(), reason="BodyParts3D GLB has not been built")
def test_shipped_skeleton():
    manifest = json.loads(MODEL.with_suffix(".manifest.json").read_text(encoding="utf-8"))
    data = MODEL.read_bytes()
    assert len(data) <= 20_000_000
    magic, version, size, chunk_size, kind = struct.unpack_from("<4sIIII", data)
    assert (magic, version, size, kind) == (b"glTF", 2, len(data), 0x4E4F534A)
    doc = json.loads(data[20:20 + chunk_size])
    assert "EXT_meshopt_compression" in doc["extensionsRequired"]
    assert manifest["units"] == "m"
    assert "BodyParts3D" in manifest["attribution"] and "Database Center for Life Science" in manifest["attribution"]
    assert "CC BY 4.0" in manifest["licence"]
    assert set(manifest["bones"]) == contract_ids()
    nodes = doc["nodes"]
    names = {node["name"]: i for i, node in enumerate(nodes) if "name" in node}

    def tris(i):
        node = nodes[i]
        count = 0
        if "mesh" in node:
            for p in doc["meshes"][node["mesh"]]["primitives"]:
                assert p.get("mode", 4) == 4
                count += doc["accessors"][p["indices"]]["count"] // 3
        return count + sum(tris(c) for c in node.get("children", []))

    total = 0
    for bone, meta in manifest["bones"].items():
        assert names[bone] in nodes[names[meta["joint"]]]["children"]
        assert meta["parts"] or meta.get("source") == "procedural"
        assert meta["tris"] == tris(names[bone]) > 0
        total += meta["tris"]
    assert total <= 300_000
    assert tris(doc["scenes"][0]["nodes"][0]) == total
    for side in ("L", "R"):
        assert names["joint_knee_"+side] in nodes[names["joint_hip_"+side]]["children"]
        assert names["joint_ankle_"+side] in nodes[names["joint_knee_"+side]]["children"]
        assert names["joint_elbow_"+side] in nodes[names["joint_shoulder_"+side]]["children"]
