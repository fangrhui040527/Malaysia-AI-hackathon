# /// script
# requires-python = ">=3.11,<3.13"
# dependencies = ["numpy==2.2.6", "trimesh==4.7.4", "fast-simplification==0.1.12", "scipy==1.15.3"]
# ///
"""Rebuild with `uv run --script scripts/build_skeleton.py` (Python 3.11, Node 18+).

Place the approved DBCLS IS-A 4.0 OBJ zip, isa_parts_list_e.txt and
isa_element_parts.txt in .cache/bodyparts3d first. This script never fetches
source data. uv / npm cache their pinned build tools on first use. All output
is generated in a temporary directory, validated, then copied into models/.
"""
from collections import defaultdict
import csv
import hashlib
import io
import json
from pathlib import Path
import re
import shutil
import struct
import subprocess
import tempfile
import zipfile

import numpy as np
import trimesh

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".cache/bodyparts3d"
MODELS = ROOT / "spine_service/static/body/models"
SOURCE = "https://dbarchive.biosciencedbc.jp/data/bodyparts3d/LATEST/"
ZIP = "isa_BP3D_4.0_obj_99.zip"
NAMES = "isa_parts_list_e.txt"
MEMBERS = "isa_element_parts.txt"
HASHES = {
    ZIP: "ac7d9ab0b3d75b4c75445f0f39e3782f309bbb321d2191f449773107ae504793",
    NAMES: "ab7796deedd49205e77f3609a1cb8c53e2bbee14ecb5c9a6ca05227469780513",
    MEMBERS: "a3de74423f943b0d724ae8f59b3a817f87c423a544f8db98113b1980817cbeaf",
}
ORD = "first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth".split()
SIDES = {"left": "L", "right": "R"}
SKULL = {"frontal bone", "occipital bone", "sphenoid bone", "ethmoid", "vomer",
         "parietal bone", "temporal bone", "lacrimal bone", "nasal bone", "palatine bone",
         "zygomatic bone", "maxilla", "inferior nasal concha"}
CARPALS = set("scaphoid lunate triquetral pisiform trapezium trapezoid capitate hamate".split())
LIMBS = set("clavicle scapula humerus radius ulna femur patella tibia fibula".split())
SPINE = {f"{n} {region} vertebra": f"{prefix}{i+1}"
         for prefix, region, size in [("C","cervical",7),("T","thoracic",12),("L","lumbar",5)]
         for i,n in enumerate(ORD[:size])}
SPINE.update(atlas="C1", axis="C2")


def contract_mapping(name):
    if name in SPINE:
        return SPINE[name]
    if name in {"sacrum", "mandible", "coccyx"}:
        return name
    if name in {"body of sternum", "manubrium", "xiphoid process"}:
        return "sternum"
    match = re.search(r"\b(left|right)\b", name)
    unsided = re.sub(r"\b(left|right) ", "", name)
    # Paired skull entries also appear as aggregate concepts. The membership
    # table de-duplicates the underlying ELEMENT IDs when both names match.
    if unsided in SKULL:
        return "skull"
    if not match:
        return None
    side = SIDES[match[1]]
    if re.fullmatch(r"(upper|lower) .* tooth", unsided):
        return "skull" if unsided.startswith("upper") else "mandible"
    if unsided in LIMBS:
        group = unsided
    elif unsided == "hip bone":
        group = "pelvis"
    elif re.fullmatch(r"\w+ (rib|costal cartilage)", unsided):
        group = "ribs"
    elif (unsided in CARPALS or "metacarpal bone" in unsided or
          re.fullmatch(r"\w+ phalanx of (thumb|\w+ finger)", unsided)):
        group = "hand"
    elif (unsided in {"talus","calcaneus","cuboid bone","navicular bone of foot","sesamoid bone of foot"}
          or unsided.endswith(("cuneiform bone","metatarsal bone"))
          or re.fullmatch(r"\w+ phalanx of \w+ toe",unsided)):
        group = "foot"
    else:
        return None
    return f"{group}_{side}"


def table(file):
    with (CACHE / file).open(encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f, delimiter="\t"))


def read_geometry():
    for name, expected in HASHES.items():
        with (CACHE / name).open("rb") as f:
            if hashlib.file_digest(f, "sha256").hexdigest() != expected:
                raise ValueError(f"Unexpected source checksum for {name}")
    members = defaultdict(set)
    for row in table(MEMBERS):
        members[row["concept id"]].add(row["element file id"])
    groups = defaultdict(set)
    for row in table(NAMES):
        bone = contract_mapping(row["en"])
        if bone:
            groups[bone].update(members[row["concept id"]])
    geometry, provenance, owners = {}, {}, {}
    with zipfile.ZipFile(CACHE / ZIP) as archive:
        objs = {Path(n).stem:n for n in archive.namelist() if n.endswith(".obj")}
        for bone, elements in sorted(groups.items()):
            meshes, names = [], []
            for element in sorted(elements):
                if element in owners:
                    raise ValueError(f"{element} belongs to {bone} and {owners[element]}")
                owners[element] = bone
                content = archive.read(objs[element])
                name = re.search(rb"^# English name : (.+)$",content,re.M)[1].decode().strip()
                names.append(name)
                mesh = trimesh.load_mesh(io.BytesIO(content),file_type="obj")
                meshes.append(mesh)
            if meshes:
                geometry[bone] = trimesh.util.concatenate(meshes)
                provenance[bone] = sorted(set(names))
    return geometry, provenance


def orient(geometry):
    # Source coordinates, confirmed from sided femurs and patella/tibia bounds:
    # x = left, z = up, -y = anterior. This permutation preserves winding.
    all_bounds = np.vstack([m.bounds for m in geometry.values()])
    height = all_bounds[:,2].max() - all_bounds[:,2].min()
    hip_y = np.mean([geometry["pelvis_"+s].bounds.mean(axis=0)[1] for s in "LR"])
    for mesh in geometry.values():
        x,y,z = np.asarray(mesh.vertices).T.copy()
        mesh.vertices = np.column_stack((x,z-all_bounds[:,2].min(),hip_y-y)) * (1.75/height)


def make_rig(geometry):
    positions, parents, attachments = {}, {}, {}

    def pivot(name,parent,at,*bones):
        positions[name] = np.asarray(at)
        parents[name] = parent
        attachments.update(dict.fromkeys(bones,name))

    def centre(bone):
        return geometry[bone].bounds.mean(axis=0)

    def end(bone, top, fraction=.10):
        verts = geometry[bone].vertices
        low, high = geometry[bone].bounds[:,1]
        depth = (high-low)*fraction
        region = verts[verts[:,1] >= high-depth] if top else verts[verts[:,1] <= low+depth]
        return (region.min(axis=0)+region.max(axis=0))/2

    if "coccyx" not in geometry:
        # No separate coccyx is named by this release. Place a disclosed proxy
        # beneath the inferior tip; do not relabel sacral tissue as a distinct bone.
        tip=end("sacrum",False,.025)
        proxy=trimesh.creation.icosphere(subdivisions=2)
        proxy.vertices *= [.007,.017,.006]
        proxy.apply_translation(tip+[0,-.014,.004])
        geometry["coccyx"]=proxy

    pivot("pelvis",None,centre("sacrum"),"pelvis_L","pelvis_R")
    pivot("sacrum","pelvis",centre("sacrum"),"sacrum","coccyx")
    parent="sacrum"
    for region,count in [("L",5),("T",12),("C",7)]:
        for i in range(count,0,-1):
            bone=f"{region}{i}"
            pivot(bone,parent,end(bone,False,.28),bone)
            parent=bone
    pivot("skull","C1",centre("C1"),"skull","mandible")
    pivot("shoulder_girdle","T1",centre("T1"))
    attachments.update(ribs_L="T6",ribs_R="T6",sternum="T6")
    for s in "LR":
        def bone(id_):
            return f"{id_}_{s}"
        def joint(id_,parent,point,*bones):
            pivot(bone(id_),parent,point,*(bone(b) for b in bones))
        joint("hip","pelvis",end(bone("femur"),True,.055),"femur")
        joint("knee",bone("hip"),(end(bone("femur"),False)+end(bone("tibia"),True))/2,"patella","tibia","fibula")
        joint("ankle",bone("knee"),end(bone("tibia"),False),"foot")
        clav = geometry[bone("clavicle")].vertices
        joint("clavicle","shoulder_girdle",clav[np.argmin(abs(clav[:,0]))],"clavicle")
        joint("scapula",bone("clavicle"),clav[np.argmax(abs(clav[:,0]))],"scapula")
        joint("shoulder",bone("scapula"),end(bone("humerus"),True),"humerus")
        joint("elbow",bone("shoulder"),end(bone("humerus"),False),"ulna","radius")
        joint("wrist",bone("elbow"),(end(bone("radius"),False)+end(bone("ulna"),False))/2,"hand")
    if set(attachments)!=set(geometry):
        raise ValueError(f"Unmapped or missing bones: {set(attachments)^set(geometry)}")
    return positions,parents,attachments


def build_scene(geometry, positions, parents, attachments):
    total_faces=sum(len(m.faces) for m in geometry.values())
    ratio=min(1,245_000/total_faces)
    scene=trimesh.Scene(base_frame="world")
    for joint,at in positions.items():
        parent=parents[joint]
        offset=at if parent is None else at-positions[parent]
        scene.graph.update(frame_from="world" if parent is None else "joint_"+parent,
                           frame_to="joint_"+joint, matrix=trimesh.transformations.translation_matrix(offset))
    for bone,mesh in sorted(geometry.items()):
        target=max(200,int(len(mesh.faces)*ratio))
        if target<len(mesh.faces):
            mesh=mesh.simplify_quadric_decimation(face_count=target)
        joint=attachments[bone]
        mesh.apply_translation(-positions[joint])
        scene.add_geometry(mesh,node_name=bone,geom_name=bone,parent_node_name="joint_"+joint)
    return scene


def encoded_counts(doc):
    nodes=doc["nodes"]
    def triangles(i):
        node=nodes[i]
        local=sum(doc["accessors"][p["indices"]]["count"]//3
                  for p in doc["meshes"][node["mesh"]]["primitives"]) if "mesh" in node else 0
        return local+sum(triangles(j) for j in node.get("children",[]))
    return {node["name"]:triangles(i) for i,node in enumerate(nodes) if "name" in node}


def main():
    geometry,provenance=read_geometry()
    orient(geometry)
    positions,parents,attachments=make_rig(geometry)
    scene=build_scene(geometry,positions,parents,attachments)
    with tempfile.TemporaryDirectory(dir=CACHE) as temp:
        work=Path(temp)
        raw=work/"source.glb"
        output=work/"skeleton.glb"
        raw.write_bytes(trimesh.exchange.gltf.export_glb(scene,include_normals=True))
        # Keep named transform nodes so each clickable mesh and articulation survives.
        # EXT compression is decoded by the viewer's three.js r170 MeshoptDecoder.
        cli=ROOT/".cache/skeleton-tools/node_modules/gltfpack/cli.js"
        cmd=["node",str(cli)] if cli.exists() else [shutil.which("npx") or "npx","--yes","gltfpack@1.0.0"]
        subprocess.run([*cmd,"-i",str(raw),"-o",str(output),"-kn","-cc","-ce","ext","-vpf"],check=True)
        data=output.read_bytes()
        json_size=struct.unpack_from("<I",data,12)[0]
        counts=encoded_counts(json.loads(data[20:20+json_size]))
        bones={id_:{"parts":provenance.get(id_,[]),"tris":counts[id_],"joint":"joint_"+joint}
               for id_,joint in sorted(attachments.items())}
        if not provenance.get("coccyx"):
            bones["coccyx"].update(source="procedural",note="Ellipsoid proxy. No individually named coccyx in the 4.0 IS-A archive.")
        total=sum(b["tris"] for b in bones.values())
        if total>300_000 or len(data)>20_000_000:
            raise ValueError(f"Asset exceeds budget: {total} triangles, {len(data)} bytes")
        manifest={"source":SOURCE+"README_e.html","archive":ZIP,"sha256":HASHES,"licence":"CC BY 4.0",
                  "attribution":"BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International",
                  "modifications":"Grouped by bone, rescaled, reoriented, simplified, rigged and meshopt-compressed; procedural coccyx.",
                  "units":"m","bones":bones}
        MODELS.mkdir(parents=True,exist_ok=True)
        manifest_file=work/"skeleton.manifest.json"
        manifest_file.write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
        output.replace(MODELS/output.name)
        manifest_file.replace(MODELS/manifest_file.name)
        print(f"{len(bones)} bones, {total:,} triangles, {len(data):,} bytes")

if __name__ == "__main__":
    main()
