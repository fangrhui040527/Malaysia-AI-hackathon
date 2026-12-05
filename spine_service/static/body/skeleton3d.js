import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { layoutLabels, poseAngles } from "../scan/spinemap.js";
import { BONE_IDS, LEVELS, boneName } from "./contract.js";
import { proceduralRig, rotationDegrees } from "./skeleton-pose.js";

const IVORY = "#e9e1cd";
const CREDIT = "Bone models: BodyParts3D © DBCLS, CC BY 4.0";
const VIEWS = { front:[0,0,1], back:[0,0,-1], left:[1,0,0], right:[-1,0,0] };
const NS = "http://www.w3.org/2000/svg";
const vector = xyz => new THREE.Vector3(...xyz);
const unitY = vector([0,1,0]);
const standard = () => new THREE.MeshStandardMaterial({color:IVORY,roughness:.7});
const clamp = THREE.MathUtils.clamp;
// Leg bones that can touch the floor. After posing, the pelvis drops (or rises) so the lowest of them is back on the
// floor: without this a lunge (hip and knee at 90°) shows as a knee lift with the standing leg straight.
const GROUND_BONES = ["foot_L","foot_R","tibia_L","tibia_R","fibula_L","fibula_R","patella_L","patella_R"];
const GROUND_SAMPLES = 400;

function primitive(s) {
  if (s.type === "egg") return new THREE.SphereGeometry(1,16,12).scale(...s.size).rotateZ(s.tilt).translate(...s.at);
  if (s.type === "box") return new THREE.BoxGeometry(...s.size).translate(...s.at);
  if (s.type === "tube") {
    const curve = new THREE.CatmullRomCurve3(s.points.map(vector));
    return new THREE.TubeGeometry(curve,Math.max(8,s.points.length*2),s.r,8,false);
  }
  const axis = vector(s.b).sub(vector(s.a)), mid = vector(s.a).lerp(vector(s.b),.5);
  return new THREE.CylinderGeometry(s.r2,s.r1,axis.length(),12)
    .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(unitY,axis.normalize())).translate(...mid.toArray());
}

function proceduralModel() {
  const model = new THREE.Group(), rig = proceduralRig(), joints = new Map();
  for (const j of rig.joints) {
    const node = new THREE.Group(), parent = joints.get(j.parent);
    node.name = "joint_"+j.id;
    node.position.copy(vector(j.at));
    if (parent) node.position.sub(parent.at);
    (parent?.node ?? model).add(node);
    joints.set(j.id,{node,at:vector(j.at)});
  }
  const material = standard();
  for (const p of rig.parts) {
    const {node,at} = joints.get(p.joint);
    const shapes = p.shapes.map(primitive);
    const geometry = mergeGeometries(shapes).translate(-at.x,-at.y,-at.z);
    shapes.forEach(g=>g.dispose());
    const mesh = new THREE.Mesh(geometry,material);
    mesh.name = p.id;
    node.add(mesh);
  }
  return model;
}

export function release(root) {
  const geometry = new Set(), materials = new Set();
  root?.traverse(o=>{
    if (o.geometry) geometry.add(o.geometry);
    if (o.material) for (const m of [].concat(o.material)) materials.add(m);
  });
  geometry.forEach(g=>g.dispose());
  materials.forEach(m=>m.dispose());
}

function indexModel(model) {
  const joints = new Map(), bones = new Map(), meshes = [];
  model.updateMatrixWorld(true);
  model.traverse(o=>{
    if (o.name.startsWith("joint_")) joints.set(o.name.slice(6),o);
    if (!BONE_IDS.includes(o.name)) return;
    const pieces=[];
    o.traverse(m=>{ if (m.isMesh) pieces.push(m); });
    if (!pieces.length) return;
    const center = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
    bones.set(o.name,{node:o,center:o.worldToLocal(center),pieces});
    for (const m of pieces) { m.userData.boneId=o.name; meshes.push(m); }
  });
  if (bones.size !== BONE_IDS.length || !joints.has("pelvis")) throw Error("Skeleton rig is incomplete");
  const previous = new Set();
  for (const bone of bones.values()) {
    bone.material = standard();
    for (const m of bone.pieces) {
      for (const mat of [].concat(m.material)) previous.add(mat);
      m.material=bone.material;
    }
  }
  previous.forEach(m=>m.dispose());
  return {joints,bones,meshes};
}

export function mountSkeleton(el, {model = "models/skeleton.glb"} = {}) {
  const host = document.createElement("div"), overlay = document.createElement("div");
  host.style.cssText = "position:relative;width:100%;height:100%;overflow:hidden;background:#13232a";
  overlay.style.cssText = "position:absolute;inset:0;pointer-events:none;overflow:hidden";
  const svg = document.createElementNS(NS,"svg");
  svg.style.cssText = "position:absolute;width:100%;height:100%;inset:0";
  const credit = document.createElement("small");
  credit.style.cssText = "position:absolute;bottom:4px;right:6px;color:#cad5d9;font:10px system-ui";
  const renderer = new THREE.WebGLRenderer({antialias:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  renderer.setClearColor(0x13232a);
  const canvas=renderer.domElement;
  canvas.style.cssText = "display:block;width:100%;height:100%";
  canvas.setAttribute("aria-label","Interactive full-body skeleton");
  host.append(canvas,overlay,credit);
  overlay.append(svg);
  el.append(host);

  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(31,1,.01,100);
  scene.add(new THREE.HemisphereLight(0xfff8e6,0x627b8c,1.65));
  for (const [xyz,intensity] of [[[1.7,2,3],2], [[-2,1,-2],1.2]]) {
    const light = new THREE.DirectionalLight(0xffffff,intensity);
    light.position.set(...xyz); scene.add(light);
  }
  const controls = new OrbitControls(camera,canvas);
  controls.minDistance=.12; controls.maxDistance=7;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const controller = new AbortController(), options = {signal:controller.signal};
  const ray = new THREE.Raycaster(), pointer=new THREE.Vector2(), point=new THREE.Vector3();
  const quatA=new THREE.Quaternion(), quatB=new THREE.Quaternion(), euler=new THREE.Euler();
  const highlights=new Map(), callbacks=new Set(), labels=[];
  let now={}, fixed={}, spine={}, morph=0, scale=1, rig, ghost, disposed=false;
  let pelvisRest=null, restFloor=0;
  const probe=new THREE.Vector3(), pelvisWorld=new THREE.Vector3();
  let w=1,h=1, hover=null, focusId=null, down=null, dirtyLabels=true, view="front";
  let manual=false;

  function frameCamera(cam, target, direction, radius) {
    cam.position.copy(target).addScaledVector(direction,radius);
    cam.lookAt(target); cam.updateMatrixWorld();
  }
  function preset(cam,name) {
    const target=vector([0,.9,0]);
    const radius=Math.max(3.65,1.65/cam.aspect);
    frameCamera(cam,target,vector(VIEWS[name]),radius);
    return target;
  }
  function setView(name) {
    if (!Object.hasOwn(VIEWS,name)) return;
    manual=false; view=name; focusId=null;
    controls.target.copy(preset(camera,name)); controls.update();
    refreshLabels();
  }
  function resize() {
    w=Math.max(1,host.clientWidth); h=Math.max(1,host.clientHeight);
    renderer.setSize(w,h,false); camera.aspect=w/h; camera.updateProjectionMatrix();
    if (!manual) controls.target.copy(preset(camera,view));
    dirtyLabels=true;
  }
  const observer=new ResizeObserver(resize);
  observer.observe(host); resize();
  controls.addEventListener("start",()=>{manual=true;});
  controls.addEventListener("change",()=>{dirtyLabels=true;});

  function anchor(id) {
    const b=rig.bones.get(id);
    return b.node.localToWorld(point.copy(b.center));
  }
  function refreshLabels() {
    for (const l of labels) { l.el.remove(); l.line.remove(); }
    labels.length=0;
    if (!rig) return;
    const rows=new Map(highlights);
    if (focusId && !rows.has(focusId)) rows.set(focusId,{level:"info",label:boneName(focusId)});
    for (const [id,{level,label}] of rows) {
      if (!rig.bones.has(id)) continue;
      const line=document.createElementNS(NS,"line"), tag=document.createElement("span");
      const tone=LEVELS[level], strong=level==="check" || id===focusId;
      line.setAttribute("stroke",tone); line.setAttribute("stroke-width",strong?"2":"1");
      tag.style.cssText="position:absolute;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;box-sizing:border-box;max-width:calc(100% - 8px);border-radius:4px;padding:3px 6px;background:#142329ed;font:12px/16px system-ui";
      tag.style.color=tone; tag.style.fontWeight=strong?"700":"500";
      tag.style.borderLeft="2px solid "+tone;
      tag.style.zIndex=id===focusId?"2":"1"; tag.textContent=label || boneName(id);
      svg.append(line); overlay.append(tag);
      labels.push({id,line,el:tag});
    }
    dirtyLabels=true;
  }
  function placeLabels() {
    const visible=[];
    for (const item of labels) {
      const p=anchor(item.id).project(camera);
      const on=Math.abs(p.x)<=1 && Math.abs(p.y)<=1 && Math.abs(p.z)<=1;
      item.el.hidden=!on; item.line.style.display=on?"":"none";
      if (on) visible.push({item,x:(p.x+1)*w/2,y:(1-p.y)*h/2});
    }
    visible.sort((a,b)=>a.y-b.y);
    const gap=Math.min(25,h/Math.max(1,visible.length));
    const ys=layoutLabels(visible.map(p=>p.y),gap,0,h);
    visible.forEach(({item,x,y},i)=>{
      const width=item.el.offsetWidth, height=item.el.offsetHeight, left=x<w*.5;
      const labelX=clamp(left?x-width-20:x+20,4,Math.max(4,w-width-4));
      const labelY=clamp(ys[i]-height/2,0,Math.max(0,h-height));
      item.el.style.transform="translate("+labelX+"px,"+labelY+"px)";
      for (const [key,value] of Object.entries({x1:x,y1:y,x2:left?labelX+width:labelX,y2:labelY+height/2})) item.line.setAttribute(key,value);
    });
    dirtyLabels=false;
  }
  // Lowest world y over a sample of the leg-bone vertices (cheap: a few thousand points per pose change).
  function lowestLegPoint() {
    let min=Infinity;
    for (const id of GROUND_BONES) {
      for (const m of rig.bones.get(id)?.pieces ?? []) {
        const pos=m.geometry.attributes.position, step=Math.max(1,Math.floor(pos.count/GROUND_SAMPLES));
        for (let i=0;i<pos.count;i+=step) {
          probe.fromBufferAttribute(pos,i).applyMatrix4(m.matrixWorld);
          if (probe.y<min) min=probe.y;
        }
      }
    }
    return min;
  }
  function ground() {
    const pelvis=rig.joints.get("pelvis");
    if (!pelvisRest || !pelvis) return;
    pelvis.position.copy(pelvisRest);
    scene.updateMatrixWorld(true);
    const drop=lowestLegPoint()-restFloor;
    if (!Number.isFinite(drop) || Math.abs(drop)<1e-4) return;
    pelvis.getWorldPosition(pelvisWorld);
    pelvisWorld.y-=drop;
    pelvis.position.copy(pelvis.parent ? pelvis.parent.worldToLocal(pelvisWorld) : pelvisWorld);
  }
  function applyPose() {
    if (!rig) return;
    let changed=false;
    for (const [id,j] of rig.joints) {
      const rotation=(pose,q)=>{
        const a=rotationDegrees(id,pose[id] ?? spine[id],scale);
        return q.setFromEuler(euler.set(...a.map(THREE.MathUtils.degToRad)));
      };
      rotation(now,quatA); rotation(fixed,quatB);
      j.quaternion.copy(quatA.slerp(quatB,morph));
      changed ||= Math.abs(j.quaternion.w)<.9999999;
    }
    ground();
    ghost.visible=changed;
    scene.updateMatrixWorld(true); dirtyLabels=true;
  }
  function paint() {
    if (!rig) return;
    for (const [id,{material}] of rig.bones) {
      const tone=LEVELS[highlights.get(id)?.level];
      material.color.set(tone ?? IVORY);
      material.emissive.set(tone ?? (hover===id ? "#9db3be" : 0));
      material.emissiveIntensity=hover===id?.75:tone?.35:0;
    }
  }
  function setHighlights(items=[]) {
    highlights.clear();
    for (const item of items) if (BONE_IDS.includes(item.bone) && Object.hasOwn(LEVELS,item.level)) highlights.set(item.bone,item);
    paint(); refreshLabels();
  }
  function focus(id) {
    if (!rig?.bones.has(id)) return;
    const target=anchor(id).clone(), back=/^(scapula|[CLT]\d|sacrum|coccyx)/.test(id);
    const direction=vector([id.endsWith("_L")?.28:id.endsWith("_R")?-.28:0,.08,back?-1:1]).normalize();
    controls.target.copy(target);
    frameCamera(camera,target,direction,Math.max(.92,.6/camera.aspect));
    manual=true; focusId=id; controls.update(); refreshLabels();
  }
  function hit(e) {
    if (!rig) return null;
    const r=canvas.getBoundingClientRect();
    pointer.set(((e.clientX-r.left)/r.width)*2-1,1-((e.clientY-r.top)/r.height)*2);
    ray.setFromCamera(pointer,camera);
    return ray.intersectObjects(rig.meshes,false)[0]?.object.userData.boneId ?? null;
  }
  function setHover(id) {
    if (hover===id) return;
    hover=id; canvas.style.cursor=id?"pointer":"grab"; paint();
  }
  canvas.addEventListener("pointermove",e=>{ if (!e.buttons) setHover(hit(e)); },options);
  canvas.addEventListener("pointerleave",()=>setHover(null),options);
  canvas.addEventListener("pointerdown",e=>{ down=[e.clientX,e.clientY]; },options);
  canvas.addEventListener("pointercancel",()=>{down=null;},options);
  canvas.addEventListener("pointerup",e=>{
    if (down && Math.hypot(down[0]-e.clientX,down[1]-e.clientY)<5) {
      const id=hit(e);
      if (id) for (const cb of callbacks) cb(id);
    }
    down=null;
  },options);
  const ready=(async()=>{
    let root, source="procedural";
    if (model) {
      try {
        const url=new URL(model,new URL("./",import.meta.url));
        if (url.origin!==location.origin) throw Error("Local model required");
        const response=await fetch(url,options);
        if (!response.ok) throw Error("Unavailable model");
        const gltf=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
          .parseAsync(await response.arrayBuffer(),new URL("./",url).href);
        root=gltf.scene; rig=indexModel(root); source="bodyparts3d";
      } catch (err) {
        release(root);
        if (disposed) throw err;
        root=null;
      }
    }
    if (disposed) { release(root); throw new DOMException("Viewer disposed","AbortError"); }
    if (!root) { root=proceduralModel(); rig=indexModel(root); }
    ghost=root.clone(true);
    const ghostMat=new THREE.MeshBasicMaterial({color:0xa7cddc,transparent:true,opacity:.14,depthWrite:false});
    ghost.traverse(o=>{ if (o.isMesh) o.material=ghostMat; });
    scene.add(ghost,root);
    scene.updateMatrixWorld(true);
    pelvisRest=rig.joints.get("pelvis")?.position.clone() ?? null;
    restFloor=lowestLegPoint();
    credit.textContent=source==="bodyparts3d"?CREDIT:"";
    applyPose(); paint(); refreshLabels(); render(performance.now());
    return {source,bones:[...rig.bones.keys()]};
  })();
  function render(time) {
    if (disposed || !rig) return;
    controls.update();
    const glow=motion.matches?.35:.35+.3*Math.sin(time*.004*Math.PI);
    for (const id of highlights.keys()) {
      const mat=rig.bones.get(id)?.material;
      if (mat) mat.emissiveIntensity=glow+(id===hover?.25:0);
    }
    if (dirtyLabels) placeLabels();
    renderer.render(scene,camera);
  }
  renderer.setAnimationLoop(render);

  return {
    ready,setView,focus,setHighlights,clearHighlights:()=>setHighlights([]),
    setPose(p={}) { now=fixed=p; morph=0; applyPose(); },
    setPoses(poses={}) { now=poses.now??{}; fixed=poses.fixed??{}; morph=0; applyPose(); },
    setMorph(t) { if (Number.isFinite(t)) { morph=clamp(t,0,1); applyPose(); } },
    setScale(k) { if ([1,2,3].includes(k)) { scale=k; applyPose(); } },
    setSpine(bones={}) { spine=poseAngles({bones}); if (bones.skull) spine.skull=bones.skull; applyPose(); },
    onBoneClick(cb) { callbacks.add(cb); return ()=>callbacks.delete(cb); },
    async snapshot({view="front",width=600,height=900}={}) {
      await ready;
      if (disposed) throw Error("Viewer disposed");
      const output=document.createElement("canvas");
      output.width=clamp(Math.round(width)||600,1,4096); output.height=clamp(Math.round(height)||900,1,4096);
      const ctx=output.getContext("2d"), cam=camera.clone(), ratio=renderer.getPixelRatio();
      cam.aspect=output.width/output.height; cam.updateProjectionMatrix();
      preset(cam,Object.hasOwn(VIEWS,view)?view:"front");
      try {
        renderer.setPixelRatio(1); renderer.setSize(output.width,output.height,false);
        renderer.render(scene,cam); ctx.drawImage(canvas,0,0);
        if (credit.textContent) {
          ctx.fillStyle="#cad5d9"; ctx.font="12px sans-serif"; ctx.textAlign="right";
          ctx.fillText(credit.textContent,output.width-6,output.height-6,output.width-12);
        }
      } finally {
        renderer.setPixelRatio(ratio); renderer.setSize(w,h,false); renderer.render(scene,camera);
      }
      return new Promise((resolve,reject)=>output.toBlob(b=>b?resolve(b):reject(Error("PNG export failed")),"image/png"));
    },
    dispose() {
      if (disposed) return;
      disposed=true; controller.abort(); callbacks.clear(); observer.disconnect();
      renderer.setAnimationLoop(null); controls.dispose(); release(scene); renderer.dispose(); host.remove();
    },
  };
}
