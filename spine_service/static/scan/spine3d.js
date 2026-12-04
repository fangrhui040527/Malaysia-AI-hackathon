// 3D spine viewer: loads the Hi3D spine model (models/, gitignored, see docs) with three.js and, when the
// model comes split into parts, tints each spinal region by the scan's status.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { regionForPart } from "./spinemap.js";

// First file that exists wins: split parts, then the web preview, then the full-quality original.
export const MODEL_CANDIDATES = ["models/spine-parts.glb", "models/spine-hi3d-preview.glb", "models/spine-hi3d.glb"];
const TONES = { normal: 0x60dfc2, watch: 0xf7d079, check: 0xff9b84 };

async function firstExisting(urls) {
  for (const url of urls) {
    try { if ((await fetch(url, { method: "HEAD" })).ok) return url; } catch { /* try next */ }
  }
  return null;
}

/** Mounts the viewer in `el`. Returns { ready: Promise<info>, dispose() }. */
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

  const ready = (async () => {
    const url = await firstExisting(MODEL_CANDIDATES);
    if (!url) throw new Error("No 3D spine model on this computer yet (see docs: Hi3D spine model).");
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const gltf = await loader.loadAsync(url);
    const model = gltf.scene;
    // Normalise: 1 unit tall, centred on the origin, standing on y.
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const s = 1 / size.y;
    model.scale.setScalar(s);
    model.position.copy(center).multiplyScalar(-s);
    scene.add(model);
    camera.position.set(0, 0.05, 2.4);
    controls.target.set(0, 0, 0);

    const meshes = [];
    model.traverse((o) => { if (o.isMesh) meshes.push(o); });
    const tinted = summary && meshes.length > 1 ? tintRegions(meshes, summary) : 0;
    render();
    return { url, parts: meshes.length, tinted };
  })();

  return {
    ready,
    dispose() {
      observer.disconnect();
      renderer.setAnimationLoop(null);
      controls.dispose();
      pmrem.dispose();
      renderer.dispose();
    },
  };
}

// Split models: parts sorted top to bottom map onto spinal regions (spinemap.js); tint non-normal regions.
function tintRegions(meshes, summary) {
  const status = Object.fromEntries((summary.regions || []).map((r) => [r.id, r.status]));
  const items = meshes.map((mesh) => {
    const b = new THREE.Box3().setFromObject(mesh);
    return { mesh, top: b.max.y, bottom: b.min.y, center: b.getCenter(new THREE.Vector3()).y };
  });
  const all = new THREE.Box3();
  meshes.forEach((m) => all.expandByObject(m));
  let tinted = 0;
  for (const it of items) {
    const region = regionForPart((all.max.y - it.center) / (all.max.y - all.min.y));
    const tone = TONES[status[region]];
    if (!tone || status[region] === "normal") continue;
    it.mesh.material = it.mesh.material.clone();
    it.mesh.material.emissive = new THREE.Color(tone);
    it.mesh.material.emissiveIntensity = 0.35;
    tinted += 1;
  }
  return tinted;
}
