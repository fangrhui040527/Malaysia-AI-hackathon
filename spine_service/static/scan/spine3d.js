// 3D spine viewer: loads the Hi3D spine model (models/, gitignored, see docs) with three.js. When the
// model comes split into parts, each part is assigned a region and a vertebra level by height
// (spinemap.js): regions are tinted by the scan status, and the scan's bone rotations can pose the chain.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { SPINE_LEVELS, levelForDepth, regionForPart, threeRotation } from "./spinemap.js";

// First file that exists wins: split parts, then the web preview, then the full-quality original.
export const MODEL_CANDIDATES = ["models/spine-parts.glb", "models/spine-hi3d-preview.glb", "models/spine-hi3d.glb"];
const TONES = { watch: 0xf7d079, check: 0xff9b84 };
// Hi3D's split ("split-to-print") colours every part differently; show one bone colour instead.
const BONE = { color: 0xe9e0c9, roughness: 0.6, metalness: 0 };

async function firstExisting(urls) {
  for (const url of urls) {
    try { if ((await fetch(url, { method: "HEAD" })).ok) return url; } catch { /* try next */ }
  }
  return null;
}

/** Mounts the viewer in `el`. Returns { ready: Promise<info>, setPosed(bool), dispose() }. */
export function mountSpine(el, summary = null) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  el.replaceChildren(renderer.domElement);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x223344, 0.6));
  const key = new THREE.DirectionalLight(0xffffff, 1.4);
  key.position.set(1.5, 2, 2.5);
  scene.add(key);

  const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 50);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.autoRotate = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  controls.autoRotateSpeed = 1.2;
  controls.addEventListener("start", () => { controls.autoRotate = false; });

  const render = () => { controls.update(); renderer.render(scene, camera); };
  const resize = () => {
    const w = el.clientWidth || 400, h = el.clientHeight || 480;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    render();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(el);
  resize();
  renderer.setAnimationLoop(render);

  let rig = null;
  const ready = (async () => {
    const url = await firstExisting(MODEL_CANDIDATES);
    if (!url) throw new Error("No 3D spine model on this computer yet (see docs: Hi3D spine model).");
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
    const model = gltf.scene;
    // Normalise: 1 unit tall, centred on the origin. The Hi3D model's front (vertebral bodies) faces +Z.
    const box = new THREE.Box3().setFromObject(model);
    const s = 1 / box.getSize(new THREE.Vector3()).y;
    model.scale.setScalar(s);
    model.position.copy(box.getCenter(new THREE.Vector3())).multiplyScalar(-s);
    scene.add(model);
    model.updateMatrixWorld(true);
    camera.position.set(0, 0.05, 2.6);
    controls.target.set(0, 0, 0);

    const meshes = [];
    model.traverse((o) => { if (o.isMesh) meshes.push(o); });
    let tinted = 0;
    if (meshes.length > 1) {
      const bone = new THREE.MeshStandardMaterial(BONE);
      meshes.forEach((m) => { m.material = bone; });
      const parts = measureParts(meshes);
      if (summary) tinted = tintRegions(parts, summary);
      rig = buildRig(model, parts);
    }
    render();
    return { url, parts: meshes.length, tinted, poseable: Boolean(rig) && Boolean(summary?.bones) };
  })();

  return {
    ready,
    /** Apply (true) or clear (false) the scan's bone rotations. No-op for single-mesh models. */
    setPosed(on) {
      if (!rig) return false;
      rig.pose(on ? summary?.bones : null);
      render();
      return true;
    },
    dispose() {
      observer.disconnect();
      renderer.setAnimationLoop(null);
      controls.dispose();
      pmrem.dispose();
      renderer.dispose();
    },
  };
}

// Depth of each part's centre from the top of the whole model (0 top, 1 bottom), in world space.
function measureParts(meshes) {
  const all = new THREE.Box3();
  meshes.forEach((m) => all.expandByObject(m));
  const height = all.max.y - all.min.y;
  return meshes.map((mesh) => {
    const b = new THREE.Box3().setFromObject(mesh);
    const c = b.getCenter(new THREE.Vector3());
    const depth = (all.max.y - c.y) / height;
    return { mesh, center: c, depth, region: regionForPart(depth), level: levelForDepth(depth) };
  }).map((p) => ({ ...p, top: all.max.y, height }));
}

function tintRegions(parts, summary) {
  const status = Object.fromEntries((summary.regions || []).map((r) => [r.id, r.status]));
  let tinted = 0;
  for (const p of parts) {
    const tone = TONES[status[p.region]];
    if (!tone) continue;
    p.mesh.material = p.mesh.material.clone();
    p.mesh.material.color.lerp(new THREE.Color(tone), 0.65);
    p.mesh.material.emissive = new THREE.Color(tone);
    p.mesh.material.emissiveIntensity = 0.25;
    tinted += 1;
  }
  return tinted;
}

// A chain of pivots from the pelvis up (L5 -> ... -> C1), matching spine_service/bones.py: L5 relative to
// world-up, each higher bone relative to the one below. Each pivot sits at the bottom of its level, on the
// column's centre line (mean centre of that level's parts). Parts are re-parented keeping their world pose.
function buildRig(model, parts) {
  const { top, height } = parts[0];
  const byLevel = new Map();
  for (const p of parts) (byLevel.get(p.level) ?? byLevel.set(p.level, []).get(p.level)).push(p);
  const axisAt = (levelId) => {
    const ps = byLevel.get(levelId) ?? [];
    const v = new THREE.Vector3();
    ps.forEach((p) => v.add(p.center));
    return ps.length ? v.divideScalar(ps.length) : null;
  };

  const groups = new Map();
  let parent = model;
  let lastAxis = new THREE.Vector3(0, 0, 0);
  for (const lv of [...SPINE_LEVELS].reverse()) { // L5 first
    const axis = axisAt(lv.id) ?? lastAxis;
    lastAxis = axis;
    const pivotWorld = new THREE.Vector3(axis.x, top - lv.to * height, axis.z);
    const g = new THREE.Group();
    g.name = `bone_${lv.id}`;
    model.add(g);
    g.position.copy(model.worldToLocal(pivotWorld.clone()));
    model.updateMatrixWorld(true);
    parent.attach(g);
    groups.set(lv.id, g);
    parent = g;
  }
  // The pelvis is its own root (contract: "pelvis ... separate root"); pivot at its top, on the centre line.
  const pelvisAxis = axisAt("pelvis") ?? new THREE.Vector3();
  const pelvis = new THREE.Group();
  pelvis.name = "bone_pelvis";
  model.add(pelvis);
  pelvis.position.copy(model.worldToLocal(new THREE.Vector3(pelvisAxis.x, top - 0.76 * height, pelvisAxis.z)));
  groups.set("pelvis", pelvis);
  model.updateMatrixWorld(true);
  for (const p of parts) groups.get(p.level)?.attach(p.mesh);

  return {
    pose(bones) {
      for (const [id, g] of groups) g.rotation.set(...threeRotation(bones?.[id] ?? [0, 0, 0]));
    },
  };
}

/** Shows the "Pose from my scan" toggle when the model and summary allow it. */
export function wirePoseToggle(button, viewer, info) {
  button.hidden = !info.poseable;
  if (!info.poseable) return;
  let on = false;
  button.onclick = () => {
    on = !on;
    viewer.setPosed(on);
    button.setAttribute("aria-pressed", String(on));
    button.textContent = on ? "Show reference shape" : "Pose from my scan";
  };
}

/** Caption under the viewer, from what the model supports. */
export function spineCaption(info) {
  if (info.tinted) return "Drag to turn. Coloured parts are regions to keep an eye on or check.";
  if (info.parts > 1) return "Drag to turn. All regions are in the typical range.";
  return "Drag to turn. Reference model of the spine; your measurements are in the cards.";
}
