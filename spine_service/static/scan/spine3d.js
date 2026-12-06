// 3D spine viewer: loads the Hi3D spine model (models/spine-parts.glb, see README) with three.js. When the
// model comes split into parts, each part is assigned a region and a vertebra level by height
// (spinemap.js): regions are tinted by the scan status, and the scan's angles can pose the chain.
// Posed, the view shows a faint reference outline, colours each piece by how far it is angled,
// labels the real angles, and draws the neck's forward lean against a vertical line.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { Line2 } from "three/addons/lines/Line2.js";
import { LineGeometry } from "three/addons/lines/LineGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import {
  NECK_IDS, SPINE_LEVELS, describeAngle, heatLevel, layoutLabels, levelForDepth, poseAngles, regionForPart,
  scaleAngles, threeRotation,
} from "./spinemap.js";
import { vertebraName } from "../app/wording.js";

// First file that exists wins: split parts, then the web preview, then the full-quality original. Resolved
// against this module, so pages outside /scan/ (history) find the same models.
export const MODEL_CANDIDATES = ["models/spine-parts.glb", "models/spine-hi3d-preview.glb", "models/spine-hi3d.glb"]
  .map((path) => new URL(path, import.meta.url).href);
export const SCALES = [1, 2, 3];
const TONES = { watch: 0xf7d079, check: 0xff9b84 };
// Hi3D's split ("split-to-print") colours every part differently; show one bone colour instead.
const BONE = { color: 0xe9e0c9, roughness: 0.6, metalness: 0 };
// Heat by heatLevel(): level, slight, clear, large.
const HEAT = [null, 0xf6e3a1, 0xf6a943, 0xff6b4a];
const HEAT_CSS = ["#9caec4", "#f6e3a1", "#f6a943", "#ff6b4a"];
const STATUS_CSS = { normal: "#60dfc2", watch: "#f6a943", check: "#ff6b4a" };
// Camera azimuth and distance; side shows the front facing right. "neck" is a side close-up of the neck.
const VIEWS = { front: { az: 0, r: 2.6 }, side: { az: -Math.PI / 2, r: 2.6 }, back: { az: Math.PI, r: 2.6 }, neck: { az: -Math.PI / 2, r: 1.05 } };
const CAM_R = 2.6, CAM_Y = 0.05;
const NECK_MAX_DEG = 75; // exaggerated neck lean is capped so the neck never folds over

async function firstExisting(urls) {
  for (const url of urls) {
    try { if ((await fetch(url, { method: "HEAD" })).ok) return url; } catch { /* try next */ }
  }
  return null;
}

// Pictures for Hi3D, in the order the standard spine's own source pictures used: front, back, left, right.
// The model's front faces +Z, so the person's left side is +X.
export const SNAPSHOT_VIEWS = [["front", 0], ["back", Math.PI], ["left", Math.PI / 2], ["right", -Math.PI / 2]];
// Like the source pictures: a shaded bone colour that stands out from the white page, spine filling ~90% of the height.
const SNAPSHOT_BONE = { color: 0xd9c9a3, roughness: 0.55, metalness: 0 };
const SNAPSHOT_R = 2.15, SNAPSHOT_EXPOSURE = 0.8;

/** Mounts the viewer in `el`. Returns { ready, setPosed(bool), setScale(k), setView(name), snapshots(), dispose() }.
 *  `modelUrl` shows that one model as it is (a scan's own Hi3D spine): no tint, no posing. */
export function mountSpine(el, summary = null, { modelUrl = null } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const overlay = document.createElement("div");
  overlay.className = "spine3d-overlay";
  overlay.hidden = true;
  overlay.setAttribute("aria-hidden", "true");
  el.replaceChildren(renderer.domElement, overlay);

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
  controls.addEventListener("start", () => { controls.autoRotate = false; turn = null; });

  const lineMats = [];
  let rig = null, ghost = null, guide = null, labels = [], posed = false, scale = 2, turn = null, bone = null;
  let w = 400, h = 480;

  const render = () => {
    if (turn) stepTurn();
    controls.update();
    if (posed && rig) placeLabels();
    renderer.render(scene, camera);
  };
  const resize = () => {
    w = el.clientWidth || 400; h = el.clientHeight || 480;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    lineMats.forEach((m) => m.resolution.set(w, h));
    render();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(el);
  resize();
  renderer.setAnimationLoop(render);

  // Camera turns around its target (azimuth, distance and target eased together).
  function stepTurn() {
    const t = Math.min(1, (performance.now() - turn.start) / turn.ms);
    const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
    const az = turn.from.az + (turn.to.az - turn.from.az) * e;
    const r = turn.from.r + (turn.to.r - turn.from.r) * e;
    const target = turn.from.target.clone().lerp(turn.to.target, e);
    camera.position.set(target.x + r * Math.sin(az), target.y + CAM_Y, target.z + r * Math.cos(az));
    controls.target.copy(target);
    if (t >= 1) turn = null;
  }

  let real = {};
  const ready = (async () => {
    const url = modelUrl ?? await firstExisting(MODEL_CANDIDATES);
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
    camera.position.set(0, CAM_Y, CAM_R);
    controls.target.set(0, 0, 0);

    const meshes = [];
    model.traverse((o) => { if (o.isMesh) meshes.push(o); });
    let tinted = 0;
    if (meshes.length > 1 && !modelUrl) {
      bone = new THREE.MeshStandardMaterial(BONE);
      meshes.forEach((m) => { m.material = bone; });
      const parts = measureParts(meshes);
      if (summary) tinted = tintRegions(parts, summary);
      ghost = makeGhost(model);
      scene.add(ghost);
      rig = buildRig(model, parts, bone);
      real = anglesFor(1);
      rig.pose({});
      guide = makeGuide(lineMats, w, h);
      scene.add(guide.group);
      labels = makeLabels(overlay, rig, real, summary);
    } else {
      // One model shown as it is (e.g. a shape-only Hi3D model): plain bone colour where it has no texture.
      // Shape-only Hi3D files carry no surface normals, which light as solid black; compute them here.
      const plain = new THREE.MeshStandardMaterial(BONE);
      meshes.forEach((m) => {
        if (!m.geometry.attributes.normal) m.geometry.computeVertexNormals();
        if (!m.material?.map) m.material = plain;
      });
    }
    render();
    return {
      url, parts: meshes.length, tinted, poseable: Boolean(rig) && Boolean(summary?.bones),
      modelNeckLeanDeg: rig?.neck ? Number(rig.neck.leanDeg.toFixed(1)) : null,
    };
  })();

  const neck = summary?.regions?.find((r) => r.id === "neck")?.angles?.forward_deg;
  // Angles to draw at k times the measured size. The trunk's bone angles are scaled; then C1-C7 bend
  // until the neck line (neck base to its top) leans k x the measured neck angle from vertical, which is
  // what the scan measured (ear over the neck base). Bending the upper joints moves the neck's top less
  // than their angle, so it repeats until the line is within 0.1 degree.
  function anglesFor(k) {
    let out = scaleAngles(poseAngles({ bones: summary?.bones }), k);
    if (neck == null || !rig.neck) return out;
    const goal = Math.min(k * neck, NECK_MAX_DEG);
    const target = { regions: [{ id: "neck", angles: { forward_deg: goal } }] };
    for (let i = 0; i < 30; i++) {
      rig.pose(out);
      const lean = rig.neck.lean();
      if (Math.abs(goal - lean) < 0.1) break;
      out = poseAngles({ ...target, bones: out }, lean);
    }
    return out;
  }

  function apply() {
    if (!rig) return;
    rig.pose(posed ? anglesFor(scale) : {});
    const neckStatus = summary?.regions?.find((r) => r.id === "neck")?.status;
    rig.paint(posed ? real : null, { watch: 2, check: 3 }[neckStatus] ?? 0);
    ghost.visible = posed;
    overlay.hidden = !posed;
    guide.group.visible = posed && neck != null && Boolean(rig.neck);
    if (guide.group.visible) guide.update(rig.neck);
    const neckLabel = labels.find((l) => l.neck);
    if (neckLabel) neckLabel.el.textContent = `Head forward ${neck.toFixed(1)}°${scale === 1 ? "" : ` (drawn ×${scale})`}`;
  }

  // Leader-line labels in a column beside the spine, kept apart vertically.
  function placeLabels() {
    const v = new THREE.Vector3();
    const pts = [];
    for (const l of labels) {
      l.anchor(v).project(camera);
      const x = ((v.x + 1) / 2) * w, y = ((1 - v.y) / 2) * h;
      const shown = x >= 0 && x <= w && y >= 0 && y <= h; // pieces out of view (neck close-up) lose their label
      l.el.hidden = !shown;
      l.line.style.display = l.dot.style.display = shown ? "" : "none";
      if (shown) pts.push({ l, x, y });
    }
    if (!pts.length) return;
    const minX = Math.min(...pts.map((p) => p.x)), maxX = Math.max(...pts.map((p) => p.x));
    // Column on the side with more room; each label kept fully inside the view.
    const right = w - maxX >= minX;
    const colX = right ? maxX + 28 : minX - 28;
    pts.sort((a, b) => a.y - b.y);
    const ys = layoutLabels(pts.map((p) => p.y), 22, 0, h);
    pts.forEach((p, i) => {
      const y = ys[i], width = p.l.el.offsetWidth;
      const left = right ? Math.max(4, Math.min(colX, w - width - 4)) : Math.min(w - width - 4, Math.max(colX - width, 4));
      p.l.el.style.top = `${y}px`;
      p.l.el.style.left = `${left}px`;
      p.l.line.setAttribute("x1", p.x); p.l.line.setAttribute("y1", p.y);
      p.l.line.setAttribute("x2", right ? left : left + width); p.l.line.setAttribute("y2", y);
      p.l.dot.setAttribute("cx", p.x); p.l.dot.setAttribute("cy", p.y);
    });
  }

  return {
    ready,
    /** Show (true) or hide (false) every angle label and its leader line. */
    setLabels(on) { el.classList.toggle("labels-off", !on); },
    /** Apply (true) or clear (false) the scan's angles. No-op for single-mesh models. */
    setPosed(on) {
      if (!rig) return false;
      posed = Boolean(on);
      apply();
      return true;
    },
    /** Draw the angles k times larger (labels keep the real values). */
    setScale(k) {
      scale = k;
      apply();
    },
    /** Current lean of the drawn neck line from vertical (degrees, forward positive), or null. */
    neckLeanDeg: () => (rig?.neck ? rig.neck.lean() : null),
    /** PNG data URLs in SNAPSHOT_VIEWS order: the spine bent at the scan's real angles (not exaggerated),
     *  plain bone colour on white, no outline or labels. The input for this person's own Hi3D spine. */
    snapshots(size = 1024) {
      if (!rig) throw new Error("This 3D model can't be bent to a scan");
      renderer.setAnimationLoop(null);
      const keep = { position: camera.position.clone(), target: controls.target.clone() };
      rig.pose(anglesFor(1));
      rig.paint(null);
      const shade = new THREE.MeshStandardMaterial(SNAPSHOT_BONE);
      for (const m of rig.meshes) m.material = shade;
      ghost.visible = false;
      guide.group.visible = false;
      scene.background = new THREE.Color(0xffffff);
      const exposure = renderer.toneMappingExposure;
      renderer.toneMappingExposure = SNAPSHOT_EXPOSURE;
      renderer.setPixelRatio(1);
      renderer.setSize(size, size, false);
      camera.aspect = 1;
      camera.updateProjectionMatrix();
      const shots = SNAPSHOT_VIEWS.map(([, az]) => {
        camera.position.set(SNAPSHOT_R * Math.sin(az), CAM_Y, SNAPSHOT_R * Math.cos(az));
        camera.lookAt(0, 0, 0);
        renderer.render(scene, camera);
        return renderer.domElement.toDataURL("image/png");
      });
      shade.dispose();
      scene.background = null;
      renderer.toneMappingExposure = exposure;
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      camera.position.copy(keep.position);
      controls.target.copy(keep.target);
      apply(); // back to what the person was looking at (pose, colours, outline)
      resize();
      renderer.setAnimationLoop(render);
      return shots;
    },
    /** Turn the camera to "front", "side", "back" or "neck" (side close-up of the neck). */
    setView(name) {
      controls.autoRotate = false;
      const view = VIEWS[name] ?? VIEWS.front;
      const off = camera.position.clone().sub(controls.target);
      const from = { az: Math.atan2(off.x, off.z), r: Math.hypot(off.x, off.z), target: controls.target.clone() };
      let az = view.az;
      while (az - from.az > Math.PI) az -= 2 * Math.PI;
      while (az - from.az < -Math.PI) az += 2 * Math.PI;
      const target = name === "neck" && rig?.neck ? rig.neck.middle() : new THREE.Vector3();
      const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
      turn = { from, to: { az, r: view.r, target }, start: performance.now(), ms: reduce ? 1 : 800 };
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

// Faint copy of the unposed model: the reference shape to compare the posed spine with.
function makeGhost(model) {
  const ghost = model.clone(true);
  const mat = new THREE.MeshBasicMaterial({ color: 0x9fc4ff, transparent: true, opacity: 0.14, depthWrite: false });
  ghost.traverse((o) => { if (o.isMesh) { o.material = mat; o.renderOrder = 2; } });
  ghost.visible = false;
  return ghost;
}

// A chain of pivots from the pelvis up (L5 -> ... -> C1), matching spine_service/bones.py: L5 relative to
// world-up, each higher bone relative to the one below. Each pivot sits at the bottom of its level, on the
// column's centre line (mean centre of that level's parts). Parts are re-parented keeping their world pose.
function buildRig(model, parts, bone) {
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
  const mids = new Map(); // level -> point at mid-height on the centre line, in the level's group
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
    g.updateMatrixWorld(true);
    mids.set(lv.id, g.worldToLocal(new THREE.Vector3(axis.x, top - ((lv.from + lv.to) / 2) * height, axis.z)));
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
  mids.set("pelvis", pelvis.worldToLocal(new THREE.Vector3(pelvisAxis.x, top - 0.82 * height, pelvisAxis.z)));
  for (const p of parts) groups.get(p.level)?.attach(p.mesh);
  for (const p of parts) p.mesh.userData.restMaterial = p.mesh.material;

  // Neck: from the base of C7 to the centre of the topmost neck part. Its lean from vertical (forward
  // positive) is the model's own; the scan's neck reading is drawn relative to it (spinemap.poseAngles).
  let neck = null;
  const neckParts = parts.filter((p) => p.region === "neck");
  if (neckParts.length && groups.has("C7")) {
    const topPart = neckParts.reduce((a, b) => (a.depth < b.depth ? a : b));
    const baseGroup = groups.get("C7");
    const base = baseGroup.getWorldPosition(new THREE.Vector3());
    const tip = topPart.center.clone();
    const holder = topPart.mesh.parent;
    neck = {
      baseGroup, holder, tipLocal: holder.worldToLocal(tip.clone()),
      length: tip.distanceTo(base),
      /** Lean of the neck line from vertical as posed now, degrees, forward positive. */
      lean() {
        const a = baseGroup.getWorldPosition(new THREE.Vector3()), b = holder.localToWorld(this.tipLocal.clone());
        return THREE.MathUtils.radToDeg(Math.atan2(b.z - a.z, b.y - a.y));
      },
      /** Midpoint of the neck as posed now, in world space. */
      middle() {
        const a = baseGroup.getWorldPosition(new THREE.Vector3());
        return a.lerp(holder.localToWorld(this.tipLocal.clone()), 0.5);
      },
      leanDeg: THREE.MathUtils.radToDeg(Math.atan2(tip.z - base.z, tip.y - base.y)),
    };
  }

  const heatMats = HEAT.map((c) => (c ? new THREE.MeshStandardMaterial({ ...BONE, color: c, emissive: c, emissiveIntensity: 0.22 }) : bone));
  return {
    groups, mids, neck, meshes: parts.map((p) => p.mesh),
    pose(angles) {
      for (const [id, g] of groups) g.rotation.set(...threeRotation(angles?.[id] ?? [0, 0, 0]));
      model.updateMatrixWorld(true);
    },
    /** Colour each piece by its real angle (or restore the region tint with null). The neck's bend is
     *  relative to the model's own neck, so the neck is coloured by its scan status instead. */
    paint(angles, neckHeat = 0) {
      for (const p of parts) {
        const heat = p.region === "neck" ? neckHeat : heatLevel(angles?.[p.level]);
        p.mesh.material = angles ? heatMats[heat] : p.mesh.userData.restMaterial;
      }
    },
  };
}

// Neck guide: dashed vertical from the neck base, the neck's line to its top, and an arc between.
function makeGuide(lineMats, w, h) {
  const group = new THREE.Group();
  const line = (color, width, dashed = false) => {
    const mat = new LineMaterial({ color, linewidth: width, dashed, dashSize: 0.025, gapSize: 0.018, depthTest: false, transparent: true });
    mat.resolution.set(w, h);
    lineMats.push(mat);
    const l = new Line2(new LineGeometry(), mat);
    l.renderOrder = 10;
    group.add(l);
    return l;
  };
  const vertical = line(0xdce6f2, 3, true), lean = line(0xff6b4a, 5), arc = line(0xff6b4a, 3);
  const set = (l, pts) => {
    l.geometry.dispose();
    l.geometry = new LineGeometry().setPositions(pts.flatMap((p) => [p.x, p.y, p.z]));
    l.computeLineDistances();
  };
  const up = new THREE.Vector3(0, 1, 0);
  return {
    group,
    update(neck) {
      const base = neck.baseGroup.getWorldPosition(new THREE.Vector3());
      const tip = neck.holder.localToWorld(neck.tipLocal.clone());
      const len = neck.length * 1.6;
      const dir = tip.clone().sub(base).normalize();
      set(vertical, [base, base.clone().addScaledVector(up, len)]);
      set(lean, [base, base.clone().addScaledVector(dir, len)]);
      const q = new THREE.Quaternion().setFromUnitVectors(up, dir), r = len * 0.5, pts = [];
      for (let i = 0; i <= 24; i++) {
        const qi = new THREE.Quaternion().slerp(q, i / 24);
        pts.push(base.clone().addScaledVector(up.clone().applyQuaternion(qi), r));
      }
      set(arc, pts);
    },
  };
}

// One label per angled piece below the neck (T1-L5, pelvis) and one for the neck as a whole.
function makeLabels(overlay, rig, real, summary) {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  overlay.replaceChildren(svg);
  const out = [];
  const add = (text, color, anchor, strong = false) => {
    const el = document.createElement("div");
    el.className = "spine3d-label" + (strong ? " strong" : "");
    el.style.setProperty("--tone", color);
    el.textContent = text;
    overlay.append(el);
    const line = document.createElementNS(NS, "line");
    line.setAttribute("stroke", color);
    const dot = document.createElementNS(NS, "circle");
    dot.setAttribute("r", strong ? 4 : 3);
    dot.setAttribute("fill", color);
    svg.append(line, dot);
    out.push({ el, line, dot, anchor });
  };
  const neckRegion = summary?.regions?.find((r) => r.id === "neck");
  const forward = neckRegion?.angles?.forward_deg;
  if (forward != null && rig.neck) {
    const n = rig.neck;
    add(`Head forward ${forward.toFixed(1)}°`, STATUS_CSS[neckRegion.status] ?? HEAT_CSS[3],
      (v) => v.copy(n.holder.localToWorld(n.tipLocal.clone())), true);
    out[out.length - 1].neck = true;
  }
  for (const [id, angle] of Object.entries(real)) {
    if (NECK_IDS.includes(id) || !rig.mids.has(id)) continue;
    const text = describeAngle(angle);
    if (!text) continue;
    const g = rig.groups.get(id), mid = rig.mids.get(id);
    add(`${id === "pelvis" ? "Pelvis" : vertebraName(id)}  ${text}`, HEAT_CSS[heatLevel(angle)], (v) => v.copy(g.localToWorld(mid.clone())));
  }
  return out;
}

/** Pose toggle plus view and angle-size controls, added after `button`. */
export function wirePoseToggle(button, viewer, info, posedView = "side") {
  button.parentElement.querySelector(".spine3d-tools")?.remove();
  button.hidden = !info.poseable;
  const tools = document.createElement("div");
  tools.className = "spine3d-tools";
  tools.innerHTML = `
    <div class="seg" role="group" aria-label="View"><span>View</span>
      <button class="ghost" data-view="front" aria-pressed="true">Front</button><button class="ghost" data-view="side" aria-pressed="false">Side</button><button class="ghost" data-view="back" aria-pressed="false">Back</button><button class="ghost" data-view="neck" aria-pressed="false" data-needs-pose hidden>Neck close-up</button></div>
    <div class="seg" role="group" aria-label="Angle size" data-scales hidden><span>Angles</span>
      ${SCALES.map((k) => `<button class="ghost" data-scale="${k}" aria-pressed="${k === 2}">${k === 1 ? "Real" : `×${k}`}</button>`).join("")}</div>
    <div class="seg" role="group" aria-label="Labels" data-needs-pose hidden><span>Labels</span>
      <button class="ghost" data-labels aria-pressed="true">Hide labels</button></div>
    <p class="spine3d-hint" hidden></p>`;
  button.after(tools);
  const press = (attr, value) => tools.querySelectorAll(`[data-${attr}]`).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset[attr] === String(value))));
  const view = (name) => { viewer.setView(name); press("view", name); };
  tools.querySelectorAll("[data-view]").forEach((b) => { b.onclick = () => view(b.dataset.view); });
  if (!info.poseable) return;

  const labelsBtn = tools.querySelector("[data-labels]");
  let labelsOn = true;
  labelsBtn.onclick = () => {
    labelsOn = !labelsOn;
    viewer.setLabels?.(labelsOn);
    labelsBtn.setAttribute("aria-pressed", String(labelsOn));
    labelsBtn.textContent = labelsOn ? "Hide labels" : "Show labels";
  };

  const hint = tools.querySelector(".spine3d-hint"), scales = tools.querySelector("[data-scales]");
  let on = false, k = 2;
  const describe = () => {
    hint.textContent = (k === 1 ? "Drawn at the measured angles." : `Drawn ${k}× the measured angles so they are easy to see; the labels show the real angles.`)
      + " Faint blue outline: reference shape. Colour: how far each piece is angled (neck: its scan result).";
  };
  tools.querySelectorAll("[data-scale]").forEach((b) => {
    b.onclick = () => { k = Number(b.dataset.scale); viewer.setScale(k); press("scale", k); describe(); };
  });
  button.onclick = () => {
    on = !on;
    viewer.setScale(k);
    viewer.setPosed(on);
    button.setAttribute("aria-pressed", String(on));
    button.textContent = on ? "Show reference shape" : "Pose from my scan";
    scales.hidden = hint.hidden = !on;
    tools.querySelectorAll("[data-needs-pose]").forEach((b) => { b.hidden = !on; });
    describe();
    view(on ? posedView : "front"); // "back" when the scan finds a sideways curve
  };
}

/** Caption under the viewer, from what the model supports. */
export function spineCaption(info) {
  if (info.tinted) return "Drag to turn. Coloured parts are regions to keep an eye on or check.";
  if (info.parts > 1) return "Drag to turn. All regions are in the typical range.";
  return "Drag to turn. Reference model of the spine; your measurements are in the cards.";
}
