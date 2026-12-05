// Render derived poses only. No camera or video element is passed to this module.
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { GIFEncoder, quantize, applyPalette } from "https://cdn.jsdelivr.net/npm/gifenc@1.0.3/dist/gifenc.esm.js";
import { release } from "./skeleton3d.js";
import { regionForPart } from "../scan/spinemap.js";

const vector = (...xyz) => new T.Vector3(...xyz);
const middle = (a, b) => a.clone().lerp(b, .5);
const difference = (a, b) => a.clone().sub(b);

function anchor(group, rest, target) {
  group.position.copy(target).sub(rest.clone().multiply(group.scale).applyQuaternion(group.quaternion));
}

function orient(group, left, right, up) {
  const z = difference(left, right).cross(up).normalize();
  const x = up.clone().cross(z);
  if (!z.lengthSq()) return false;
  group.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(x, up, z));
  return true;
}

function rig(scene, body, spine) {
  // Use matte colours so small bones stay legible after GIF quantisation.
  for (const model of [body, spine]) {
    const material = new T.MeshStandardMaterial({color:model === spine ? 0x60dfc2 : 0xe9e1cd});
    model.traverse(node => { if (node.isMesh) node.material = material; });
  }
  const joint = name => body.getObjectByName("joint_" + name).getWorldPosition(vector());
  function part(...names) {
    const group = new T.Group();
    scene.add(group);
    for (const name of names) group.attach(body.getObjectByName(name));
    return group;
  }
  const chest = part("sternum", "ribs_L", "ribs_R", "scapula_L", "scapula_R", "clavicle_L", "clavicle_R");
  const skull = part("skull", "mandible");
  const skullBase = joint("skull");
  const ear = skullBase.clone().add(vector(0,.045,0));
  const hip = middle(joint("hip_L"), joint("hip_R"));
  const shoulder = middle(joint("shoulder_L"), joint("shoulder_R"));
  const width = joint("shoulder_L").distanceTo(joint("shoulder_R"));
  const length = hip.distanceTo(shoulder);

  // Register the Hi3D model to the BodyParts3D shoulder and hip levels.
  // Fit the neck as one piece between shoulders and skull, without posing vertebrae.
  spine.rotation.y = Math.PI; // Seat the thoracic column behind the ribs.
  const box = new T.Box3().setFromObject(spine);
  const height = length / .72;
  spine.scale.setScalar(height / box.getSize(vector()).y);
  spine.position.copy(hip).sub(box.getCenter(vector()).multiply(spine.scale));
  spine.position.y += height * .37;
  chest.add(spine);
  const neck = part();
  const top = hip.y + .87 * height;
  spine.updateMatrixWorld(true);
  for (const node of [...spine.children]) {
    const y = new T.Box3().setFromObject(node).getCenter(vector()).y;
    if (regionForPart((top-y)/height) === "neck") neck.attach(node);
  }

  const limbs = [];
  for (const side of [0, 1]) {
    const suffix = side ? "_R" : "_L", s = side ? -1 : 1;
    function limb(names, a, b, start, end) {
      const group = part(...names.map(name => name + suffix));
      const origin = joint(start + suffix);
      const axis = typeof end === "string" ? difference(joint(end + suffix), origin) : end;
      limbs.push({ group, a: a + side, b: b + side, origin, length: axis.length(), axis: axis.normalize() });
    }
    limb(["humerus"], 11,13,"shoulder","elbow");
    limb(["radius","ulna"], 13,15,"elbow","wrist");
    limb(["hand"], 15,19,"wrist",vector(.02*s,-.12,.04));
    limb(["femur"], 23,25,"hip","knee");
    limb(["tibia","fibula","patella"], 25,27,"knee","ankle");
    limb(["foot"], 27,31,"ankle",vector(.045*s,-.06,.16));
  }
  return p => {
    const up = vector(0,1,0);
    chest.visible = Boolean(p[11] && p[12] && p[23] && p[24]);
    chest.quaternion.identity();
    if (chest.visible) {
      const base = middle(p[23], p[24]);
      up.copy(middle(p[11],p[12])).sub(base);
      const scale = up.length() / length;
      chest.scale.set(p[11].distanceTo(p[12]) / width, scale, scale);
      chest.visible = orient(chest, p[11], p[12], up.normalize());
      anchor(chest, hip, base);
    }
    const ears = p[7] && p[8] && middle(p[7],p[8]);
    const headUp = ears && p[0]
      ? difference(p[0],ears).cross(difference(p[7],p[8])).normalize() : up;
    skull.visible = Boolean(ears && orient(skull,p[7],p[8],headUp));
    if (skull.visible) {
      skull.scale.setScalar(chest.visible ? chest.scale.y : p[7].distanceTo(p[8]) / .15);
      anchor(skull, ear, ears);
    }
    neck.visible = chest.visible && skull.visible;
    if (neck.visible) {
      const base = middle(p[11],p[12]);
      const dir = skull.localToWorld(skullBase.clone()).sub(base);
      neck.scale.copy(chest.scale).y = dir.length() / (top-shoulder.y);
      neck.quaternion.setFromUnitVectors(up,dir.normalize()).multiply(chest.quaternion);
      anchor(neck,shoulder,base);
    }
    for (const {group,a,b,origin,axis,length} of limbs) {
      group.visible = Boolean(p[a] && p[b] && p[a].distanceToSquared(p[b]) > 1e-10);
      if (!group.visible) continue;
      const dir = difference(p[b],p[a]);
      group.scale.setScalar(dir.length() / length);
      const rest = axis.clone().applyQuaternion(chest.quaternion);
      group.quaternion.setFromUnitVectors(rest,dir.normalize()).multiply(chest.quaternion);
      anchor(group,origin,p[a]);
    }
  };
}

// Resample at playback time, interpolating only landmarks visible at both ends.
function sample(frames, t, key) {
  const i = frames.findIndex(f => f.t >= t);
  const a = frames[Math.max(0,i-1)], b = frames[i];
  const mix = a === b ? 1 : (t-a.t)/(b.t-a.t);
  const points = {};
  for (const [id,xyz] of Object.entries((mix < .5 ? a : b)[key])) {
    points[id] = a[key][id] && b[key][id]
      ? vector(...a[key][id]).lerp(vector(...b[key][id]), mix) : vector(...xyz);
  }
  return points;
}

// Show the tracked image coordinates alongside the inferred 3D pose at the
// same instant. Both views are mirrored and keep a fixed scale over the clip.
function cameraPoints(ctx, frames, size, width, caption) {
  const bounds = new T.Box3().setFromPoints(frames.flatMap(p => Object.values(p)));
  const center = bounds.getCenter(vector()), extent = bounds.getSize(vector());
  const scale = Math.min((width-42)/Math.max(.1,extent.x), (size-96)/Math.max(.1,extent.y));
  const edges = [[11,12],[23,24],[7,8],[0,7],[0,8]];
  for (const s of [0,1]) {
    for (const [a,b] of [[11,13],[13,15],[15,19],[11,23],[23,25],[25,27],[27,29],[27,31],[29,31]]) {
      edges.push([a+s,b+s]);
    }
  }
  const colors = ["#bcacff","#60dfc2"];
  return p => {
    const xy = i => [size+width/2+(center.x-p[i].x)*scale, caption+size/2+(center.y-p[i].y)*scale];
    ctx.fillStyle = "#101b2d";
    ctx.fillRect(size,caption,width,size);
    ctx.lineWidth = 3;
    for (const [a,b] of edges) {
      if (!p[a] || !p[b]) continue;
      ctx.strokeStyle = a%2 === b%2 ? colors[a%2] : "#bfcee3";
      ctx.beginPath();
      ctx.moveTo(...xy(a));
      ctx.lineTo(...xy(b));
      ctx.stroke();
    }
    for (const i of Object.keys(p)) {
      ctx.fillStyle = +i ? colors[i%2] : "#ffffff";
      ctx.beginPath();
      ctx.arc(...xy(i),4,0,2*Math.PI);
      ctx.fill();
    }
    ctx.fillStyle = colors[1];
    ctx.fillText("Left",size+width*.32,size+12);
    ctx.fillStyle = colors[0];
    ctx.fillText("Right",size+width*.68,size+12);
  };
}

export async function motionGif({start,end,frames}, demo, signal) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const scene = new T.Scene();
  scene.background = new T.Color(0x0b1220);
  scene.add(new T.HemisphereLight(0xfff8e6,0x627b8c,1.65));
  const key = new T.DirectionalLight(0xfff9ea,2.4);
  key.position.set(-3,4,5);
  scene.add(key);
  const size = 512, width = 256, caption = 32;
  const canvas = document.createElement("canvas");
  canvas.width = size + width;
  canvas.height = size + caption * 2;
  const ctx = canvas.getContext("2d", {willReadFrequently:true});
  const gif = GIFEncoder();
  let renderer, poster;
  try {
    const [{scene:body},{scene:spine}] = await Promise.all(
      ["./models/skeleton.glb","../scan/models/spine-parts.glb"].map(path => loader.loadAsync(new URL(path,import.meta.url).href))
    );
    scene.add(body,spine);
    signal.throwIfAborted();
    const pose = rig(scene,body,spine);
    body.visible = false; // Unused spine and pelvis from the limb model.
    const count = Math.max(2,Math.round((end-start)/100));
    const times = Array.from({length:count}, (_,i) => start+(end-start)*i/count);
    const poses = times.map(t => sample(frames,t,"points"));
    const images = times.map(t => sample(frames,t,"image"));
    const drawPoints = cameraPoints(ctx,images,size,width,caption);
    const bounds = new T.Box3();
    for (const points of poses) {
      pose(points);
      for (const group of scene.children) if (group.isGroup && group.visible) bounds.expandByObject(group);
    }
    if (bounds.isEmpty()) throw new RangeError("Too few connected joints were visible for a 3D skeleton. Try a wider view.");
    // A single fixed view retains travel across the frame.
    const center = bounds.getCenter(vector()), extent = bounds.getSize(vector());
    const radius = Math.max(extent.x,extent.y) * .54;
    const camera = new T.OrthographicCamera(-radius,radius,radius,-radius,.01,100);
    camera.position.copy(center).z += 5 + extent.z;
    renderer = new T.WebGLRenderer({antialias:true});
    renderer.setSize(size,size,false);
    ctx.fillStyle = "#121c2e";
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.fillStyle = "#c5d2e1";
    ctx.textAlign = "center";
    ctx.font = "16px system-ui";
    ctx.fillText((demo ? "Demo" : "CueLab tracking test") + "  ·  Hi3D spine  ·  BodyParts3D © DBCLS  ·  CC BY 4.0",canvas.width/2,canvas.height-10);
    ctx.font = "bold 18px system-ui";
    ctx.fillText("3D estimate",size/2,22);
    ctx.fillText("Camera points",size+width/2,22);
    for (const [i,points] of poses.entries()) {
      signal.throwIfAborted();
      pose(points);
      renderer.render(scene,camera);
      ctx.setTransform(-1,0,0,1,size,caption);
      ctx.drawImage(renderer.domElement,0,0);
      ctx.resetTransform();
      drawPoints(images[i]);
      poster ??= canvas.toDataURL();
      const rgba = ctx.getImageData(0,0,canvas.width,canvas.height).data;
      const palette = quantize(rgba,128);
      gif.writeFrame(applyPalette(rgba,palette),canvas.width,canvas.height,{palette,delay:100});
      await new Promise(resolve => setTimeout(resolve,0));
    }
    gif.finish();
    return { blob: new Blob([gif.bytes()],{type:"image/gif"}), poster };
  } finally {
    release(scene);
    renderer?.dispose();
    renderer?.forceContextLoss();
  }
}
