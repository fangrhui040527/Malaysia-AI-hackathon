// Fixed-length anatomical rig. The same projection drives the visible bones
// and the diagram. No camera element or other recording enters this module.
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { release } from "./skeleton3d.js";
import { drawPoints, fitDepth, frameAt, handAxes, handId, handSide, maxTrackingGap, neighbour, poseBlends, viewDirection, visibleAreas } from "./motion-clip.js";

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
const height = 714;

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
      links.push({s,base:"finger",a:handId(s,i),b:handId(s,i+1),node,
        axis:end.clone().sub(pivot).normalize(),bones:[name]});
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
  const accents = new Map();
  body.traverse(m => {
    if (!m.isMesh) return;
    old.add(m.material);
    m.material = new T.MeshStandardMaterial({roughness:.72});
    meshes.push(m);
    // Colour the joint end itself, even when it hides the scapula or kneecap.
    const part = m.name.startsWith("humerus_") ? "shoulder" : /^(femur|tibia)_/.test(m.name) ? "knee" : null;
    if (part) {
      const id = part+m.name.slice(-2), pivot = world(joint(id));
      const p = m.geometry.attributes.position, colors = new Float32Array(p.count*3);
      const red = new T.Color(0xff314b), ivory = new T.Color(0xefe4ce);
      for (let i=0;i<p.count;i++) {
        const distance = vec().fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld).distanceTo(pivot);
        red.clone().lerp(ivory,T.MathUtils.smoothstep(distance,.055,.09)).toArray(colors,3*i);
      }
      accents.set(m,{id,colors:new T.BufferAttribute(colors,3)});
    }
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
      links.push({a:a+s,b:b+s,s,base,node:joint(base+side),
        length:typeof tip === "string" ? axis.length() : 0,axis:axis.normalize(),bones});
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
  const seen = new Map();
  function aim(node,axis,dir) {
    if (!dir) return;
    const parent = node.parent.getWorldQuaternion(new T.Quaternion());
    node.quaternion.setFromUnitVectors(axis,dir.clone().normalize().applyQuaternion(parent.invert()));
  }
  function orient(node,q) {
    node.quaternion.copy(rotation(node.parent).invert()).multiply(q);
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
  const lastRoll = new Map();
  const samples3D = frames.map(f => {
    function track(node,dir) {
      if (dir) seen.set(node,f.t);
      else if (f.t-(seen.get(node) ?? -Infinity) > maxTrackingGap) node.quaternion.identity();
      return dir;
    }
    const shoulders = offset(f,12,11), hips = offset(f,24,23);
    const torso = shoulders && hips && offset(f,23,11)?.add(offset(f,24,12) ?? vec()).normalize();
    if (track(pelvis,hips ?? shoulders)) basis(pelvis,hips ?? shoulders,torso?.lengthSq() ? torso : up);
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
    if (ears && nose) basis(skull,ears,nose.cross(ears).normalize());
    else aim(skull,right,ears);
    const paint = new Map();
    const hands = [handAxes(f,0),handAxes(f,1)];
    const anchored = offset(f,i,i+1) && samples.length;
    for (const {a,b,node,axis,bones,length,base,s} of links) {
      const d = track(node,base === "finger" && !hands[s] ? null : offset(f,a,b));
      if (d && length && anchored) {
        d.multiplyScalar(scale);
        // Correct small errors accumulated higher in the chain, keeping
        // wrist/ankle endpoints close without dislocating the joints.
        const error = vec(...f.image[a]).sub(center(f)).multiplyScalar(scale).add(middle()).sub(world(node));
        error.z = 0;
        d.add(error.clampLength(0,.12*length));
        d.z = fitDepth(d.x,d.y,d.z,length);
      }
      const h = hands[s];
      if (base === "wrist" && h) {
        orient(node,axes(vec(...h.forward),vec(...h.radial)).multiply(handRest[s].clone().invert()));
        lastRoll.set(node,f.t);
      } else if (base === "elbow" && d && h && Math.abs(d.clone().normalize().dot(vec(...h.radial).normalize())) < .85) {
        // Let radius and ulna follow forearm roll, keeping the wrist on target.
        const rest = axes(axis,vec(0,1,0).applyQuaternion(handRest[s]));
        orient(node,axes(d,vec(...h.radial)).multiply(rest.invert()));
        lastRoll.set(node,f.t);
      } else if (d && f.t-lastRoll.get(node) <= maxTrackingGap) {
        // During a brief hand dropout preserve roll while following the
        // visible arm. The missing palm is still grey and labelled Unclear.
        const q = rotation(node), from = axis.clone().applyQuaternion(q);
        orient(node,q.premultiply(new T.Quaternion().setFromUnitVectors(from,d.normalize())));
      } else aim(node,axis,d);
      for (const n of bones) paint.set(n,Boolean(d));
      if (base === "wrist") paint.set(bones[0],Boolean(h));
    }
    if (anchored) {
      seen.set(body,f.t);
      body.position.set(0,0,0);
      const target = center(f).sub(center(samples[0])).multiplyScalar(scale).add(origin);
      body.position.copy(target.sub(middle()));
    } else if (f.t-seen.get(body) > maxTrackingGap) {
      body.position.set(0,0,0);
    }
    const tracked = meshes.map(m => {
      const n = m.name;
      return paint.has(n) ? paint.get(n)
        : /skull|mandible/.test(n) ? Boolean(ears)
        : /clavicle|scapula/.test(n) ? Boolean(shoulders)
        : /pelvis|sacrum/.test(n) ? Boolean(hips)
        : Boolean(torso);
    });
    return {tracked,hands,position:body.position.clone(),rotations:joints.map(rotation),
      visible:joints.map(j => seen.get(j) === f.t)};
  });
  // Filter in world space so opposing parent and child rotations don't
  // cancel a quick flick. Limit how far smoothing may shift any observation.
  const smooth = samples3D.map((sample,index) => {
    const position = sample.position.clone(), rotations = sample.rotations.map(q => q.clone());
    for (const [j,weight] of poseBlends(frames,index,frames[index].t)) {
      const other = samples3D[j];
      position.lerp(other.position,weight);
      rotations.forEach((q,k) => {
        const link = links[k-trunk.length];
        const roll = link && (link.base === "wrist" || link.base === "elbow");
        const compatible = !roll || Boolean(other.hands[link.s]) === Boolean(sample.hands[link.s]);
        q.slerp(other.visible[k] && compatible ? other.rotations[k] : sample.rotations[k],weight);
      });
    }
    position.sub(sample.position).clampLength(0,.012).add(sample.position);
    return {position,rotations:rotations.map((q,k) => {
      const raw = sample.rotations[k];
      // Keep the peak of a fast swing when the neighbours differ sharply.
      const limit = (links[k-trunk.length]?.base === "finger" ? .13 : .06) / Math.max(1,raw.angleTo(q)/.08);
      return raw.clone().rotateTowards(q,limit);
    })};
  });
  function pose(index,t,upper,watch=[]) {
    const [j,weight] = neighbour(frames,index,t);
    body.position.lerpVectors(smooth[index].position,smooth[j].position,weight);
    joints.forEach((node,k) => {
      const link = links[k-trunk.length];
      const lost = !samples3D[j].visible[k] || (link?.base === "wrist" && samples3D[index].hands[link.s] && !samples3D[j].hands[link.s]);
      const q = smooth[index].rotations[k].clone();
      if (!lost) q.slerp(smooth[j].rotations[k],weight);
      // Re-align the elbow, then the wrist, AFTER smoothing. Use the
      // camera diagram's interpolated targets and preserve forearm twist.
      if (samples.length && samples3D[index].visible[k] && (link?.base === "shoulder" || link?.base === "elbow")) {
        const shoulder = 11+link.s, goal = offset(frames[index],shoulder,link.b);
        if (goal) {
          const next = offset(frames[j],shoulder,link.b);
          if (next && !lost) goal.lerp(next,weight);
          goal.multiplyScalar(scale).add(world(joint(link.s ? "shoulder_R" : "shoulder_L"))).sub(world(node));
          const dir = link.axis.clone().applyQuaternion(q), current = dir.clone().multiplyScalar(link.length);
          const delta = goal.sub(current);
          delta.z = 0;
          // Leave tiny tracking fluctuations to the smoother.
          const gain = T.MathUtils.smoothstep(delta.length(),.003,.009);
          current.addScaledVector(delta.clampLength(0,.25*link.length),gain);
          current.z = fitDepth(current.x,current.y,dir.z*link.length,link.length);
          if (current.lengthSq()) q.premultiply(new T.Quaternion().setFromUnitVectors(dir,current.normalize()));
        }
      }
      orient(node,q);
    });
    // Colour only the nearby bones, never an entire arm or leg.
    const red = new Set(watch.flatMap(({part,side}) => part === "shoulder"
      ? ["scapula_"+side,"clavicle_"+side] : ["patella_"+side]));
    meshes.forEach((m,k) => {
      m.visible = !(upper && legs.has(m.name));
      const tracked = samples3D[index].tracked[k], accent = accents.get(m);
      const tinted = Boolean(accent && tracked && watch.some(a => a.part+"_"+a.side === accent.id));
      if (tinted !== m.material.vertexColors) {
        if (tinted) m.geometry.setAttribute("color",accent.colors);
        m.material.vertexColors = tinted;
        m.material.needsUpdate = true;
      }
      m.material.color.set(!tracked ? 0x536681 : tinted ? 0xffffff : red.has(m.name) ? 0xff314b : 0xefe4ce);
    });
    body.updateMatrixWorld(true);
    return samples3D[index].hands.map((hand,s) => {
      if (!hand) return "Unclear";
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
  return {pose,bounds};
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
    const upperPoints = frames.map(f => ({image:Object.fromEntries(Object.entries(f.image).filter(([id]) => id < 25 || id >= 33))}));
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
    function draw(canvas,frame,view,t=frame?.t) {
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#18263c";
      ctx.fillRect(0,0,960,height);
      ctx.textAlign = "center";
      ctx.font = "bold 24px system-ui";
      ctx.fillStyle = "#eef3fa";
      ctx.fillText(partial ? "Camera points · Partial" : "Camera points",780,32,346);
      const watch = visibleAreas(areas,frame,view);
      const names = ["shoulder","knee"].flatMap(part => {
        const pair = watch.filter(a => a.part === part);
        return pair.length === 2 ? ["Both "+part+"s"] : pair.map(a => a.label);
      });
      if (names.length) ctx.fillStyle = "#ff8796";
      const hidden = areas.filter(a => !watch.includes(a));
      const label = names.length ? "Be aware · "+names.join(" · ")
        : hidden.length ? "Highlight hidden · "+(view === "upper" && hidden.every(a=>a.part==="knee")
          ? "Choose full body" : "Limited tracking") : "Estimated pose · Smoothed";
      ctx.fillText(label,300,32,574);
      if (frame) {
        const index = frames.indexOf(frame);
        const hands = pose(index,t,view === "upper",watch);
        renderer.render(scene,cameras[view]);
        ctx.setTransform(-1,0,0,1,600,46);
        ctx.drawImage(renderer.domElement,0,0);
        ctx.setTransform(1,0,0,1,600,46);
        drawPoints(ctx,view === "upper" ? upperPoints : frames,index,360,580,...neighbour(frames,index,t));
        ctx.resetTransform();
        ctx.font = "bold 22px system-ui";
        hands.forEach((label,s) => {
          ctx.fillStyle = label === "Unclear" ? "#bed0e7" : "#79e6d3";
          ctx.fillText((s ? "Right hand" : "Left hand")+" · "+label,300+s*360,657);
        });
      } else {
        ctx.fillText("Tracking lost",480,340);
      }
      ctx.fillStyle = "#bed0e7";
      ctx.font = "19px system-ui";
      const time = frame ? (t/1000).toFixed(2)+" s · " : "";
      ctx.fillText(`${demo ? "Demo · " : ""}${time}Mirrored · Red doesn’t predict pain · Grey = untracked · BodyParts3D © DBCLS · CC BY 4.0`,480,696,930);
    }
    return {draw,dispose};
  } catch (err) { dispose(); throw err; }
}

export async function saveGif(player,frames,view,signal) {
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
    player.draw(canvas,frameAt(frames,t),view,t);
    const rgba = ctx.getImageData(0,0,960,height).data, palette = quantize(rgba,256);
    gif.writeFrame(applyPalette(rgba,palette),960,height,{palette,delay:3000/count});
  }
  gif.finish();
  const url = URL.createObjectURL(new Blob([gif.bytes()],{type:"image/gif"}));
  Object.assign(document.createElement("a"),{href:url,download:"cuelab-skeleton.gif"}).click();
  setTimeout(() => URL.revokeObjectURL(url),1000);
}
