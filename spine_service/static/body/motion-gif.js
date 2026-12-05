// Fixed-length anatomical rig. The same projection drives the visible bones
// and the diagram. No camera element or other recording enters this module.
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { release } from "./skeleton3d.js";
import { drawPoints, frameAt, maxTrackingGap, poseBlends, viewDirection } from "./motion-clip.js";

const vec = (...xyz) => new T.Vector3(...xyz);
const world = o => o.getWorldPosition(vec());
const up = vec(0,1,0), right = vec(1,0,0);
const offset = (f,a,b) => {
  const d = viewDirection(f,a,b);
  return d && vec(...d);
};
const median = v => v.sort((a,b) => a-b)[Math.floor(v.length/2)];

function rig(body,frames) {
  const joint = id => body.getObjectByName("joint_"+id);
  const pelvis = joint("pelvis"), skull = joint("skull"), girdle = joint("shoulder_girdle");
  const old = new Set(), meshes = [];
  body.traverse(m => {
    if (!m.isMesh) return;
    old.add(m.material);
    m.material = new T.MeshStandardMaterial({roughness:.72});
    meshes.push(m);
  });
  old.forEach(m => m.dispose());

  const links = [], legs = new Set();
  for (const s of [0,1]) {
    const side = s ? "_R" : "_L", sign = s ? -1 : 1;
    for (const [a,b,base,tip,names] of [
      [11,13,"shoulder","elbow",["humerus"]],
      [13,15,"elbow","wrist",["ulna","radius"]],
      [15,19,"wrist",vec(.02*sign,-.12,.04),["hand"]],
      [23,25,"hip","knee",["femur"]],
      [25,27,"knee","ankle",["patella","tibia","fibula"]],
      [27,31,"ankle",vec(.045*sign,-.06,.16),["foot"]],
    ]) {
      const bones = names.map(n => n+side);
      const axis = typeof tip === "string" ? joint(tip+side).position.clone() : tip;
      const group = (a>=23 ? "leg" : "arm")+side;
      links.push({a:a+s,b:b+s,node:joint(base+side),axis:axis.normalize(),bones,group});
      if (a>=23) bones.forEach(n => legs.add(n));
    }
  }

  // Track translation with ONE anchor and scale for the entire capture.
  // Switching anchors or scaling each frame makes the skeleton jump or stretch.
  const anchor = [[23,"hip"],[11,"shoulder"],[7,"skull"]].map(([i,name]) => {
    const samples = frames.filter(f => offset(f,i,i+1));
    return {i,name,samples};
  }).sort((a,b) => b.samples.length-a.samples.length)[0];
  const {i,name,samples} = anchor;
  const center = f => vec(...f.image[i]).lerp(vec(...f.image[i+1]),.5);
  const middle = () => name === "skull" ? world(skull)
    : world(joint(name+"_L")).lerp(world(joint(name+"_R")),.5);
  const origin = middle();
  const width = name === "skull" ? .15 : world(joint(name+"_L")).distanceTo(world(joint(name+"_R")));
  const scale = width/Math.max(.035,median(samples.map(f => offset(f,i,i+1).length())) || width);

  const joints = [pelvis,girdle,skull,...links.map(link => link.node)];
  const seen = new Map();
  function aim(node,axis,dir) {
    if (!dir) return;
    const parent = node.parent.getWorldQuaternion(new T.Quaternion());
    node.quaternion.setFromUnitVectors(axis,dir.clone().normalize().applyQuaternion(parent.invert()));
  }
  function basis(node,x,y) {
    const z = x.clone().cross(y).normalize();
    if (!z.lengthSq()) return;
    const matrix = new T.Matrix4().makeBasis(y.clone().cross(z),y,z);
    const parent = node.parent.getWorldQuaternion(new T.Quaternion());
    node.quaternion.setFromRotationMatrix(matrix).premultiply(parent.invert());
  }
  // Resolve brief dropouts in capture order, never in playback/seek order.
  // The visibility colours still come from the individual, unfiltered frame.
  const samples3D = frames.map(f => {
    function track(node,dir) {
      if (dir) seen.set(node,f.t);
      else if (f.t-(seen.get(node) ?? -Infinity) > maxTrackingGap) node.quaternion.identity();
      return dir;
    }
    const shoulders = offset(f,12,11), hips = offset(f,24,23);
    const torso = shoulders && hips && offset(f,23,11)?.add(offset(f,24,12) ?? vec()).normalize();
    if (track(pelvis,hips ?? shoulders)) basis(pelvis,hips ?? shoulders,torso?.lengthSq() ? torso : up);
    aim(girdle,right,track(girdle,shoulders));
    const ears = track(skull,offset(f,8,7)), nose = offset(f,8,0);
    if (ears && nose) basis(skull,ears,nose.cross(ears).normalize());
    else aim(skull,right,ears);
    const paint = new Map();
    for (const {a,b,node,axis,bones,group} of links) {
      const d = track(node,offset(f,a,b));
      aim(node,axis,d);
      for (const n of bones) paint.set(n,d ? group : null);
    }
    if (offset(f,i,i+1) && samples.length) {
      seen.set(body,f.t);
      body.position.set(0,0,0);
      const target = center(f).sub(center(samples[0])).multiplyScalar(scale).add(origin);
      body.position.copy(target.sub(middle()));
    } else if (f.t-seen.get(body) > maxTrackingGap) {
      body.position.set(0,0,0);
    }
    const regions = meshes.map(m => {
      const n = m.name;
      return paint.has(n) ? paint.get(n)
        : /skull|mandible/.test(n) ? ears && "head"
        : /clavicle|scapula/.test(n) ? shoulders && "torso"
        : /pelvis|sacrum/.test(n) ? hips && "torso"
        : torso && "torso";
    });
    return {regions,position:body.position.clone(),rotations:joints.map(j => j.quaternion.clone())};
  });
  function pose(index,t,focus,upper) {
    for (const [j,weight] of poseBlends(frames,index,t)) {
      const {position,rotations} = samples3D[j];
      if (weight === 1) body.position.copy(position);
      else body.position.lerp(position,weight);
      joints.forEach((joint,k) => joint.quaternion.slerp(rotations[k],weight));
    }
    meshes.forEach((m,k) => {
      const region = samples3D[index].regions[k];
      m.visible = !(upper && legs.has(m.name));
      m.material.color.set(!region ? 0x536681 : region === focus ? 0xfab53c : 0xefe4ce);
    });
    body.updateMatrixWorld(true);
  }
  // Fit both views once. Include resting parts so the model doesn't resize
  // when a wrist disappears or the person turns sideways.
  const bounds = {full:new T.Box3(),upper:new T.Box3()};
  for (const [index,f] of frames.entries()) {
    pose(index,f.t,"",false);
    for (const m of meshes) {
      const box = new T.Box3().setFromObject(m);
      bounds.full.union(box);
      if (!legs.has(m.name)) bounds.upper.union(box);
    }
  }
  return {pose,bounds};
}

export async function mountReplay(frames,demo,signal) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const scene = new T.Scene();
  scene.background = new T.Color(0x101c30);
  scene.add(new T.HemisphereLight(0xfff8e6,0x7e8fba,1.35));
  for (const [x,y,z,color,power] of [[-3,4,5,0xfff4de,2],[3,1,-2,0x8bdeff,2.3]]) {
    const light = new T.DirectionalLight(color,power);
    light.position.set(x,y,z);
    scene.add(light);
  }
  let renderer;
  function dispose() {
    release(scene);
    renderer?.dispose();
    renderer?.forceContextLoss();
  }
  try {
    const {scene:body} = await loader.loadAsync(new URL("./models/skeleton.glb",import.meta.url).href);
    scene.add(body);
    signal.throwIfAborted();
    const {pose,bounds} = rig(body,frames);
    renderer = new T.WebGLRenderer({antialias:true});
    renderer.setSize(600,580,false);
    const cameras = {};
    for (const [name,box] of Object.entries(bounds)) {
      const size = box.getSize(vec()), aspect = 600/580;
      const half = .535*Math.max(size.y,size.x/aspect);
      const cam = new T.OrthographicCamera(-half*aspect,half*aspect,half,-half,.01,100);
      box.getCenter(cam.position).z += 5+size.z;
      cameras[name] = cam;
    }
    function draw(canvas,frame,focus,view,t=frame?.t) {
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#18263c";
      ctx.fillRect(0,0,960,670);
      ctx.textAlign = "center";
      ctx.font = "bold 24px system-ui";
      ctx.fillStyle = "#eef3fa";
      ctx.fillText(demo ? "Demo skeleton" : "Estimated pose · Smoothed",300,32);
      ctx.fillText("Camera points",780,32);
      if (frame) {
        const index = frames.indexOf(frame);
        pose(index,t,focus,view === "upper");
        renderer.render(scene,cameras[view]);
        ctx.setTransform(-1,0,0,1,600,46);
        ctx.drawImage(renderer.domElement,0,0);
        ctx.setTransform(1,0,0,1,600,46);
        drawPoints(ctx,frames,index,360,580,focus);
        ctx.resetTransform();
      } else {
        ctx.fillText("Tracking lost",480,340);
      }
      ctx.fillStyle = "#bed0e7";
      ctx.font = "19px system-ui";
      ctx.fillText(`${frame ? (frame.t/1000).toFixed(2)+" s   ·   " : ""}Mirrored   ·   Grey = untracked   ·   BodyParts3D © DBCLS · CC BY 4.0`,480,654);
    }
    return {draw,dispose};
  } catch (err) { dispose(); throw err; }
}

export async function saveGif(player,frames,focus,view,signal) {
  const {GIFEncoder,quantize,applyPalette} = await import("https://cdn.jsdelivr.net/npm/gifenc@1.0.3/dist/gifenc.esm.js");
  const canvas = document.createElement("canvas");
  canvas.width = 960;
  canvas.height = 670;
  const ctx = canvas.getContext("2d",{willReadFrequently:true}), gif = GIFEncoder();
  const count = 60;
  for (let i=0;i<count;i++) {
    await new Promise(resolve => setTimeout(resolve,0));
    signal.throwIfAborted();
    const t = frames[0].t + (frames.at(-1).t-frames[0].t)*i/(count-1);
    player.draw(canvas,frameAt(frames,t),focus,view,t);
    const rgba = ctx.getImageData(0,0,960,670).data, palette = quantize(rgba,256);
    gif.writeFrame(applyPalette(rgba,palette),960,670,{palette,delay:3000/count});
  }
  gif.finish();
  const url = URL.createObjectURL(new Blob([gif.bytes()],{type:"image/gif"}));
  Object.assign(document.createElement("a"),{href:url,download:"cuelab-skeleton.gif"}).click();
  setTimeout(() => URL.revokeObjectURL(url),1000);
}
