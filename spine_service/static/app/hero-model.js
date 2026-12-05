// Small turntable for a section card's art: swaps the fallback SVG for a 3D model.
// The SVG stays if WebGL or the model fails, so the card never ends up empty.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

export async function mountHeroModel(box, url) {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  } catch { return; }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  let gltf;
  try { gltf = await new GLTFLoader().loadAsync(url); } catch (e) { console.warn("hero model:", e); renderer.dispose(); return; }

  const scene = new THREE.Scene();
  const model = gltf.scene;
  // The Hi3D texture already has lighting baked in, so show it unlit.
  model.traverse((o) => {
    if (o.isMesh) o.material = new THREE.MeshBasicMaterial({ map: o.material.map, side: THREE.DoubleSide });
  });
  const bounds = new THREE.Box3().setFromObject(model);
  const size = bounds.getSize(new THREE.Vector3());
  model.position.sub(bounds.getCenter(new THREE.Vector3()));
  const pivot = new THREE.Group();
  pivot.add(model);
  scene.add(pivot);

  const camera = new THREE.PerspectiveCamera(28, 1, 0.01, 20);
  const fit = () => {
    const w = box.clientWidth, h = box.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const half = THREE.MathUtils.degToRad(camera.fov / 2);
    const byHeight = (size.y / 2) / Math.tan(half);
    const byWidth = (Math.max(size.x, size.z) / 2) / (Math.tan(half) * camera.aspect);
    camera.position.set(0, 0, Math.max(byHeight, byWidth) * 1.12 + size.z / 2);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
  };

  renderer.domElement.setAttribute("aria-hidden", "true");
  box.replaceChildren(renderer.domElement);
  box.classList.add("has-model");
  fit();
  new ResizeObserver(fit).observe(box);

  let visible = true;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(box);
  const tick = () => {
    const t = performance.now() / 1000; // shared clock keeps every card in step
    // Positive Y rotation carries the side facing the camera from left to right.
    pivot.rotation.y = still ? -0.35 : t * 0.6;
    renderer.render(scene, camera);
  };
  if (still) tick();
  else renderer.setAnimationLoop(() => { if (visible && !document.hidden) tick(); });
}
