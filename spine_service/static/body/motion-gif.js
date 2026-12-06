// Fixed-length anatomical rig. The same projection drives the visible bones
// and the diagram. No camera element or other recording enters this module.
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { anatomy } from "./motion-anatomy.js";
import { release } from "./skeleton3d.js";
import { activeAt, displayHands, drawPoints, fitDepth, frameAt, handAxes, handId, handSide, maxTrackingGap, motionCurve, neighbour, poseBlends, stabilizePositions, viewDirection, visibleAreas } from "./motion-clip.js";

const vec = (...xyz) => new T.Vector3(...xyz);
const world = o => o.getWorldPosition(vec());
const up = vec(0,1,0), right = vec(1,0,0);
const offset = (f,a,b) => {
  const d = viewDirection(f,a,b);
  return d && vec(...d);
};
const median = v => v.sort((a,b) => a-b)[Math.floor(v.length/2)];
const rotation = node => node.getWorldQuaternion(new T.Quaternion());
function axes(forward,radial) {
  const x = forward.clone().normalize(), z = x.clone().cross(radial).normalize();
  return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x,z.clone().cross(x),z));
}

// Rest directions measured from the wrist and index/little metacarpals
// of this asset. Its two hands have opposite thumb sides.
const handRest = [1,-1].map(s => axes(vec(8*s,-94,22),vec(52*s,-13,-5)));
const height = 746;

// The GLB groups all the hand bones into a single mesh. Split at the
// existing disconnected surfaces so rotation never bends a solid phalanx.
// Joint centres in wrist-local mm, measured on this BodyParts3D asset.
function rigFingers(hand,s,links) {
  const chains = [
    [[32,-22,16],[55,-54,34],[64,-80,48],[73,-100,57]],
    [[37,-98,25],[47,-134,42],[55,-147,56],[58,-159,71]],
    [[17,-97,26],[23,-135,49],[25,-156,65],[27,-168,80]],
    [[-6,-93,26],[-2,-129,48],[-1,-149,64],[-1,-156,80]],
    [[-20,-85,29],[-26,-115,43],[-29,-132,57],[-30,-144,67]],
  ];
  const segments = [];
  chains.forEach((chain,finger) => {
    const pivots = chain.map(([x,y,z]) => vec(s ? -x : x,y,z).multiplyScalar(.001));
    let parent = hand.parent;
    for (let k=0;k<3;k++) {
      const pivot = pivots[k], end = pivots[k+1], i = 1+4*finger+k;
      const node = new T.Group();
      parent.add(node);
      node.position.copy(pivot).sub(k ? pivots[k-1] : vec());
      const name = hand.name+"_"+i;
      links.push({s,base:"finger",finger,k,a:handId(s,i),b:handId(s,i+1),node,
        axis:end.clone().sub(pivot).normalize()});
      segments.push({node,name,pivot,centre:pivot.clone().lerp(end,.5),indices:[]});
      parent = node;
    }
  });
  const g = hand.geometry, pos = g.attributes.position, tris = g.index.array;
  const root = Array.from({length:pos.count},(_,i) => i);
  function find(i) {
    while (root[i] !== i) i = root[i] = root[root[i]];
    return i;
  }
  for (let i=0;i<tris.length;i+=3) {
    root[find(tris[i+1])] = root[find(tris[i+2])] = find(tris[i]);
  }
  const islands = new Map(), palm = [];
  for (let i=0;i<pos.count;i++) {
    const id = find(i);
    if (!islands.has(id)) islands.set(id,{sum:vec(),count:0});
    const part = islands.get(id);
    part.sum.add(vec().fromBufferAttribute(pos,i));
    part.count++;
  }
  for (const part of islands.values()) {
    const centre = part.sum.divideScalar(part.count);
    let distance = .019;
    part.indices = palm;
    for (const segment of segments) {
      const d = centre.distanceTo(segment.centre);
      if (d < distance) { distance = d; part.indices = segment.indices; }
    }
  }
  for (const i of tris) islands.get(find(i)).indices.push(i);
  g.setIndex(palm);
  for (const {node,name,pivot,indices} of segments) {
    const geom = new T.BufferGeometry().setAttribute("position",pos).setAttribute("normal",g.attributes.normal);
    geom.setIndex(indices);
    geom.boundingBox = new T.Box3();
    for (const i of indices) geom.boundingBox.expandByPoint(vec().fromBufferAttribute(pos,i));
    const m = new T.Mesh(geom,hand.material);
    m.name = name;
    m.position.copy(pivot).negate();
    node.add(m);
  }
}

function rig(body,frames) {
  const joint = id => body.getObjectByName("joint_"+id);
  const pelvis = joint("pelvis"), skull = joint("skull"), girdle = joint("shoulder_girdle"), neck = joint("C7");
  const old = new Set(), meshes = [];
  const fingers = [];
  for (const s of [0,1]) {
    if (frames.some(f => f.image[handId(s,9)])) rigFingers(body.getObjectByName(s ? "hand_R" : "hand_L"),s,fingers);
  }
  body.updateMatrixWorld(true);
  body.traverse(m => {
    if (!m.isMesh) return;
    old.add(m.material);
    m.material = new T.MeshStandardMaterial({roughness:.72});
    meshes.push(m);
  });
  old.forEach(m => m.dispose());
  const layers = anatomy(body,meshes);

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
      links.push({a:a+s,b:b+s,s,base,node:joint(base+side),
        length:typeof tip === "string" ? axis.length() : 0,axis:axis.normalize()});
      if (a>=23) bones.forEach(n => legs.add(n));
    }
  }

  // Track translation with ONE anchor and scale for the entire capture.
  // Switching anchors or scaling each frame makes the skeleton jump or stretch.
  const anchor = [[11,"shoulder"],[23,"hip"],[7,"skull"]].map(([i,name]) => {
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
  frames = stabilizePositions(frames,scale);

  // Calibrate each pair of long bones once. Cancel inherited scale at the
  // next joint so fitting an upper arm never stretches a wrist or hand.
  for (const link of links) {
    let factor = 1;
    if (link.length && samples.length) {
      const spans = frames.flatMap(f => [0,1].map(s => offset(f,link.a-link.s+s,link.b-link.s+s)))
        .filter(Boolean).map(d => d.length()*scale);
      if (spans.length >= 5) factor = T.MathUtils.clamp(median(spans)/link.length,.82,1.18);
      link.length *= factor;
    }
    link.node.scale.setScalar(factor/link.node.parent.getWorldScale(vec()).x);
  }
  const chest = joint("T12");
  links.push(...fingers);
  const trunk = [pelvis,chest,girdle,neck,skull], joints = [...trunk,...links.map(link => link.node)];
  const local = joints.map((_,k) => ["wrist","finger"].includes(links[k-trunk.length]?.base));
  const forearms = links.filter(l => l.base === "elbow");
  const seen = new Map();
  function aim(node,axis,dir) {
    if (!dir) return;
    // Transport the previous roll through overhead and inverted poses.
    // Starting from the resting axis each time flips near 180 degrees.
    const from = axis.clone().applyQuaternion(node.quaternion);
    const to = dir.clone().normalize().applyQuaternion(rotation(node.parent).invert());
    node.quaternion.premultiply(new T.Quaternion().setFromUnitVectors(from,to)).normalize();
  }
  function orient(node,q) {
    node.quaternion.copy(rotation(node.parent).invert()).multiply(q);
  }
  function basis(node,x,y) {
    const z = x.clone().normalize().cross(y);
    if (z.lengthSq()<.04) return;
    z.normalize();
    const matrix = new T.Matrix4().makeBasis(y.clone().cross(z),y,z);
    const parent = node.parent.getWorldQuaternion(new T.Quaternion());
    node.quaternion.setFromRotationMatrix(matrix).premultiply(parent.invert());
  }
  // Preserve a missing joint's local pose so it travels with its parent.
  // Resolve this in capture order, independent of scrubbing and GIF export.
  let lastUp = up;
  const samples3D = frames.map(f => {
    function track(node,dir) {
      if (dir) seen.set(node,f.t);
      return dir;
    }
    const shoulders = offset(f,12,11), hips = offset(f,24,23);
    const torso = shoulders && hips && offset(f,23,11)?.add(offset(f,24,12) ?? vec()).normalize();
    if (torso?.lengthSq()) lastUp = torso;
    const across = hips ?? (seen.has(chest) ? null : shoulders);
    if (track(pelvis,across)) basis(pelvis,across,lastUp);
    // The rib cage turns with the shoulders in a stroke. Infer a single
    // trunk turn from the two visible axes, never individual vertebrae.
    if (track(chest,torso?.lengthSq())) {
      basis(chest,shoulders,torso);
      chest.quaternion.copy(new T.Quaternion().rotateTowards(chest.quaternion,1.05));
    }
    aim(girdle,right,track(girdle,shoulders));
    const ears = track(skull,offset(f,8,7)), nose = offset(f,8,0);
    const head = ears && shoulders && offset(f,11,7)?.add(offset(f,12,8) ?? vec());
    aim(neck,up,track(neck,head));
    if (ears && nose && nose.clone().normalize().cross(ears.clone().normalize()).length()>.22) basis(skull,ears,nose.cross(ears).normalize());
    else aim(skull,right,ears);
    const hands = [handAxes(f,0),handAxes(f,1)];
    const anchored = offset(f,i,i+1) && samples.length;
    for (const {a,b,node,axis,length,base,s,finger,k} of links) {
      const h = hands[s];
      // A lone pose-index point cannot establish palm roll. Keep the hand
      // attached in its last local pose (neutral if never observed).
      const missing = !h && (base === "finger" || base === "wrist");
      const d = track(node,missing ? null : offset(f,a,b));
      if (d && length && anchored) {
        d.multiplyScalar(scale);
        // Correct small errors accumulated higher in the chain, keeping
        // wrist/ankle endpoints close without dislocating the joints.
        const error = vec(...f.image[a]).sub(center(f)).multiplyScalar(scale).add(middle()).sub(world(node));
        error.z = 0;
        d.add(error.clampLength(0,.12*length));
        d.z = fitDepth(d.x,d.y,d.z,length);
      }
      if (base === "wrist" && h) {
        orient(node,axes(vec(...h.forward),vec(...h.radial)).multiply(handRest[s].clone().invert()));
      } else if (base === "finger" && d) {
        // Distal finger joints curl in the plane of the first phalanx.
        // Dampen sideways detector noise while allowing splay and thumb motion.
        if (finger && k) {
          const first = handId(s,1+4*finger), root = offset(f,first,handId(s,2+4*finger));
          const radial = vec(...h.radial).normalize();
          if (root) radial.projectOnPlane(root.normalize()).normalize();
          d.addScaledVector(radial,-.85*d.dot(radial));
        }
        // Each finger bends relative to its parent. Don't accumulate roll.
        node.quaternion.identity();
        aim(node,axis,d);
      } else aim(node,axis,d);
    }
    if (anchored) {
      body.position.set(0,0,0);
      const target = center(f).sub(center(samples[0])).multiplyScalar(scale).add(origin);
      body.position.copy(target.sub(middle()));
    }
    const estimated = new Set();
    if (!ears || !nose) estimated.add("head");
    if (!torso || !anchored) estimated.add("torso");
    for (const {s,node,base} of links) {
      if (seen.get(node) === f.t && (base !== "wrist" || hands[s])) continue;
      const part = ["wrist","finger"].includes(base) ? "hand" : ["shoulder","elbow"].includes(base) ? "arm" : "leg";
      estimated.add((s ? "R " : "L ")+part);
    }
    if (f.rejected?.size) estimated.add("tracking spike");
    return {estimated,hands,position:body.position.clone(),
      rotations:joints.map((node,k) => local[k] ? node.quaternion.clone() : rotation(node)),
      visible:joints.map(j => seen.get(j) === f.t)};
  });
  // Long bones follow world directions. Hands use forearm-relative rotations
  // and fingers use parent-relative bends so smoothing doesn't trail the arm.
  const smooth = samples3D.map((sample,index) => {
    const position = sample.position.clone(), rotations = sample.rotations.map(q => q.clone());
    for (const [j,weight] of poseBlends(frames,index,frames[index].t)) {
      const other = samples3D[j];
      position.lerp(other.position,weight);
      rotations.forEach((q,k) => {
        if (!local[k]) q.slerp(other.visible[k] ? other.rotations[k] : sample.rotations[k],weight);
      });
    }
    position.sub(sample.position).clampLength(0,.012).add(sample.position);
    return {position,rotations:rotations.map((q,k) => {
      const raw = sample.rotations[k];
      // Keep the peak of a fast swing when the neighbours differ sharply.
      const limit = .06 / Math.max(1,raw.angleTo(q)/.08);
      return raw.clone().rotateTowards(q,limit);
    })};
  });
  local.forEach((relative,k) => {
    if (!relative) return;
    const {base,s} = links[k-trunk.length];
    const valid = samples3D.map(p => p.visible[k] && (base !== "finger" || Boolean(p.hands[s])));
    const rotationAt = i => samples3D[i].rotations[k];
    const candidates = [];
    for (let i=1;i<frames.length-1;i++) {
      // At high capture rates the neighbouring finger readings can
      // be two frames apart. Still check for a single inverted palm.
      const l = i-(frames[i-1].handSkipped ? 2 : 1);
      const r = i+(frames[i+1].handSkipped ? 2 : 1);
      if (!valid[l] || !valid[i] || !valid[r]) continue;
      const dt = frames[r].t-frames[l].t;
      if (dt>200) continue;
      const a = rotationAt(l), b = rotationAt(r), raw = rotationAt(i);
      const span = a.angleTo(b), mid = a.clone().slerp(b,(frames[i].t-frames[l].t)/dt);
      // A single inverted palm surrounded by agreeing poses is unreliable.
      if (raw.angleTo(mid)>1.15 && span<.5) {
        valid[i] = false;
        samples3D[i].estimated.add((s ? "R " : "L ")+"hand");
        if (base === "wrist") samples3D[i].hands[s] = null;
      } else {
        candidates.push({i,l,r,mid,span});
      }
    }
    for (const {i,l,r,mid,span} of candidates) {
      if (valid[l] && valid[r]) smooth[i].rotations[k].slerp(mid,.5/(1+(span/.8)**2));
    }
    let prev;
    for (let i=0;i<frames.length;i++) {
      if (!valid[i]) {
        if (prev != null) smooth[i].rotations[k].copy(smooth[prev].rotations[k]);
        continue;
      }
      // Bridge brief hand occlusions. For longer ones hold the previous
      // grip and ease back in over the final 150 ms, always labelled estimated.
      if (prev != null && prev<i-1) {
        const gap = frames[i].t-frames[prev].t;
        const blendMs = gap<=300 ? gap : maxTrackingGap;
        for (let m=prev+1;m<i;m++) {
          const weight = Math.max(0,1-(frames[i].t-frames[m].t)/blendMs);
          smooth[m].rotations[k].slerp(smooth[i].rotations[k],weight);
        }
      }
      prev = i;
    }
  });
  // Fit elbow and wrist at the *observations*. Re-fitting depth at every
  // display tick introduces kinks as a fast swing approaches full extension.
  smooth.forEach(({rotations},i) => {
    const elbows = [vec(),vec()];
    links.forEach(({base,s,axis,length,b},n) => {
      if (base !== "shoulder" && base !== "elbow") return;
      const k = trunk.length+n, q = rotations[k];
      const dir = axis.clone().applyQuaternion(q);
      const goal = samples.length && samples3D[i].visible[k] && offset(frames[i],11+s,b);
      if (goal) {
        const current = dir.clone().multiplyScalar(length);
        const delta = goal.multiplyScalar(scale).sub(elbows[s]).sub(current);
        delta.z = 0;
        const gain = T.MathUtils.smoothstep(delta.length(),.003,.009);
        current.addScaledVector(delta.clampLength(0,.25*length),gain);
        current.z = fitDepth(current.x,current.y,dir.z*length,length);
        if (current.lengthSq()) q.premultiply(new T.Quaternion().setFromUnitVectors(dir,current.normalize()));
      }
      if (base === "shoulder") elbows[s].copy(axis).applyQuaternion(q).multiplyScalar(length);
    });
  });
  // An elbow or wrist can disappear for a frame mid-stroke. Bridge only
  // short, bounded gaps on the rig. Visibility and raw points stay intact.
  links.forEach(({base},n) => {
    if (base!=="shoulder" && base!=="elbow") return;
    const k = trunk.length+n;
    let prev;
    for (let i=0;i<frames.length;i++) {
      if (!samples3D[i].visible[k]) continue;
      if (prev!=null && frames[i].t-frames[prev].t<=100) {
        for (let j=prev+1;j<i;j++) smooth[j].rotations[k].slerpQuaternions(
          smooth[prev].rotations[k],smooth[i].rotations[k],(frames[j].t-frames[prev].t)/(frames[i].t-frames[prev].t));
      }
      prev=i;
    }
  });
  const travel = motionCurve(frames,smooth.map(p => p.position.toArray()));
  const curves = joints.map((_,k) => {
    // q and -q represent the same pose. Keep neighbours on one hemisphere.
    let prev;
    return motionCurve(frames,smooth.map(p => {
      const q = p.rotations[k];
      if (prev && prev.dot(q)<0) q.set(-q.x,-q.y,-q.z,-q.w);
      prev = q;
      return q.toArray();
    }));
  });
  function pose(index,t,upper,watch=[],muscles=false) {
    const [j,weight] = neighbour(frames,index,t);
    body.position.fromArray(travel(index,j,weight));
    joints.forEach((node,k) => {
      const link = links[k-trunk.length];
      const q = new T.Quaternion().fromArray(curves[k](index,j,weight)).normalize();
      if (local[k]) {
        node.quaternion.copy(q);
        if (link.base === "wrist") {
          // Distribute the filtered palm roll to the radius and ulna only.
          // Opposite wrist rotation keeps the hand and its pivot unchanged.
          const {axis,node:elbow} = forearms[link.s];
          const v = axis.clone().multiplyScalar(axis.dot(vec(q.x,q.y,q.z)));
          const twist = new T.Quaternion(v.x,v.y,v.z,q.w);
          if (twist.lengthSq()>.02) {
            elbow.quaternion.multiply(twist.normalize());
            node.quaternion.premultiply(twist.invert());
          }
        }
        return;
      }
      orient(node,q);
    });
    const red = new Set(watch.map(a=>a.part+"_"+a.side));
    layers.paint(red,upper,muscles);
    for (const m of meshes) m.visible = !(upper && legs.has(m.name));
    body.updateMatrixWorld(true);
    return samples3D[index].hands.map((hand,s) => {
      if (!hand && !(frames[index].handSkipped && frames[index].image[17+s] && samples3D[index-1]?.hands[s]
        && samples3D[index+1]?.hands[s] && frames[index+1].t-frames[index-1].t<=100)) return "Unclear";
      const q = rotation(joint(s ? "wrist_R" : "wrist_L")).multiply(handRest[s]);
      return handSide(vec(0,0,s ? -1 : 1).applyQuaternion(q).z);
    });
  }
  // Fit both views once. Include resting parts so the model doesn't resize
  // when a wrist disappears or the person turns sideways.
  const bounds = {full:new T.Box3(),upper:new T.Box3()};
  for (const [index,f] of frames.entries()) {
    pose(index,f.t,false);
    for (const m of meshes) {
      const box = new T.Box3().setFromObject(m);
      bounds.full.union(box);
      if (!legs.has(m.name)) bounds.upper.union(box);
    }
  }
  return {pose,bounds,samples3D,filtered:frames,layers};
}

export async function mountReplay(frames,demo,signal,areas=[],partial) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const scene = new T.Scene();
  scene.background = new T.Color(0x101c30);
  scene.add(new T.HemisphereLight(0xfff8e6,0x7e8fba,1.35));
  for (const [x,y,z,color,power] of [[-3,4,5,0xfff4de,2],[3,1,-2,0x8bdeff,2.3]]) {
    const light = new T.DirectionalLight(color,power);
    light.position.set(x,y,z);
    scene.add(light);
  }
  let renderer,model;
  function dispose() {
    model?.layers.dispose();
    release(scene);
    renderer?.dispose();
    renderer?.forceContextLoss();
  }
  try {
    const {scene:body} = await loader.loadAsync(new URL("./models/skeleton.glb",import.meta.url).href);
    scene.add(body);
    signal.throwIfAborted();
    const display = frames.map((f,i)=>displayHands(f,frames[i-1],frames[i+1] ?? null));
    model = rig(body,display);
    const {pose,bounds,samples3D,filtered,layers} = model;
    const slowerHands = frames.some(f=>f.handSkipped);
    let loaded = false;
    async function loadMuscles() {
      if (loaded) return;
      const asset = await loader.loadAsync(new URL("./motion-muscles.glb",import.meta.url).href);
      if (signal.aborted) { release(asset.scene); signal.throwIfAborted(); }
      layers.attach(asset.scene);
      loaded = true;
    }
    const upperPoints = display.map(f => ({handSkipped:f.handSkipped,image:Object.fromEntries(Object.entries(f.image).filter(([id]) => id < 25 || id >= 33))}));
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
    function draw(canvas,frame,view,t=frame?.t,{muscles=false}={}) {
      if (canvas.height !== height) canvas.height = height;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#18263c";
      ctx.fillRect(0,0,960,height);
      ctx.textAlign = "center";
      ctx.font = "bold 24px system-ui";
      ctx.fillStyle = "#eef3fa";
      ctx.fillText(partial ? "Camera points · Partial" : "Camera points",780,32,346);
      const index = frame ? frames.indexOf(frame) : Math.max(0,frames.findLastIndex(f => f.t<=t));
      const watch = visibleAreas(areas,frame && filtered[index],view);
      const names = ["shoulder","elbow","hip","knee"].flatMap(part => {
        const labels = [...new Set(watch.filter(a => a.part === part).map(a => a.label))];
        return labels.length === 2 ? ["Both "+part+"s"] : labels;
      });
      if (names.length) ctx.fillStyle = "#ff8796";
      const hidden = areas.filter(a => !watch.includes(a) && activeAt(a,frame?.t ?? t));
      const reason = watch.some(a=>a.fast)
        ? (watch.some(a=>a.comparison) ? "Speed & angle" : "Fast movement") : "Angle comparison";
      const motion = !frame ? "Tracking lost · Pose held" : names.length ? [reason,...names].join(" · ")
        : hidden.length ? "Review hidden · "+(view === "upper" && hidden.every(a=>a.part==="knee" || a.part==="hip")
          ? "Choose full body" : "Limited tracking") : "";
      ctx.fillText(motion || "Estimated pose · Smoothed",300,32,574);
      const hands = pose(index,frame ? t : frames[index].t,view === "upper",watch,muscles);
      renderer.render(scene,cameras[view]);
      ctx.setTransform(-1,0,0,1,600,46);
      ctx.drawImage(renderer.domElement,0,0);
      ctx.resetTransform();
      if (frame) {
        ctx.setTransform(1,0,0,1,600,46);
        drawPoints(ctx,view === "upper" ? upperPoints : display,index,360,580,...neighbour(frames,index,t));
        ctx.resetTransform();
        ctx.font = "bold 22px system-ui";
        hands.forEach((label,s) => {
          ctx.fillStyle = label === "Unclear" ? "#bed0e7" : "#79e6d3";
          ctx.fillText((s ? "Right hand" : "Left hand")+" · "+label,300+s*360,657);
        });
      } else {
        ctx.fillText("No camera points",780,340);
      }
      const estimated = [...samples3D[index].estimated].filter(p => {
        if (view!=="full" && p.endsWith("leg")) return false;
        // Don't flash a tracking-loss warning between scheduled finger
        // measurements when both surrounding grips were clear.
        return !(frame?.handSkipped && p.endsWith("hand") && hands[p[0]==="L" ? 0 : 1]!=="Unclear"
          && !samples3D[index-1].estimated.has(p) && !samples3D[index+1].estimated.has(p));
      });
      ctx.fillStyle = frame && !estimated.length ? "#bed0e7" : "#ffd47c";
      ctx.font = "bold 20px system-ui";
      ctx.fillText(!frame ? "Showing the last pose until tracking resumes"
        : estimated.length ? "Limited tracking · "+estimated.join(", ")
        : slowerHands ? "Finger motion estimated between readings" : "Pose fitted to camera points",480,690,930);
      ctx.fillStyle = "#bed0e7";
      ctx.font = "19px system-ui";
      const time = (t/1000).toFixed(2)+" s · ";
      ctx.fillText(`${demo ? "Demo · " : ""}${time}Mirrored · ${muscles ? "Illustrative muscles" : "Estimated pose"} · Red doesn’t predict pain · BodyParts3D © DBCLS · CC BY 4.0`,480,728,930);
    }
    return {draw,dispose,loadMuscles};
  } catch (err) { dispose(); throw err; }
}

export async function saveGif(player,frames,view,signal,options) {
  const {GIFEncoder,quantize,applyPalette} = await import("https://cdn.jsdelivr.net/npm/gifenc@1.0.3/dist/gifenc.esm.js");
  const canvas = document.createElement("canvas");
  canvas.width = 960;
  canvas.height = height;
  const ctx = canvas.getContext("2d",{willReadFrequently:true}), gif = GIFEncoder();
  const count = 60;
  for (let i=0;i<count;i++) {
    await new Promise(resolve => setTimeout(resolve,0));
    signal.throwIfAborted();
    const t = frames[0].t + (frames.at(-1).t-frames[0].t)*i/(count-1);
    player.draw(canvas,frameAt(frames,t),view,t,options);
    const rgba = ctx.getImageData(0,0,960,height).data, palette = quantize(rgba,256);
    gif.writeFrame(applyPalette(rgba,palette),960,height,{palette,delay:3000/count});
  }
  gif.finish();
  const url = URL.createObjectURL(new Blob([gif.bytes()],{type:"image/gif"}));
  Object.assign(document.createElement("a"),{href:url,download:"cuelab-skeleton.gif"}).click();
  setTimeout(() => URL.revokeObjectURL(url),1000);
}
