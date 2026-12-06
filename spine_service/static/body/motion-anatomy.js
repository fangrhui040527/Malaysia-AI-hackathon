// BodyParts3D © DBCLS, CC BY 4.0. Both assets use the same rest coordinates.
// Skin weights and tint masks are illustrative, never inputs to the analysis.
import * as T from "three";
import { PAIN_REGIONS } from "./contract.js";

const smooth = T.MathUtils.smoothstep;
const red = new T.Color(0xff193f), bone = new T.Color(0xefe4ce), muscle = new T.Color(0x4fbdb8);
const regions = Object.keys(PAIN_REGIONS).filter(id=>/^(shoulder|elbow|hip|knee)_/.test(id));

// Capture inverse transforms before the rig calibrates lengths or moves.
// Loading the optional layer later must not bind it in the current pose.
export function anatomy(body,meshes) {
  const nodes = [], index = {}, pivot = {};
  body.traverse(node => {
    if (!node.name.startsWith("joint_")) return;
    const id = node.name.slice(6);
    index[id] = nodes.length;
    nodes.push(node);
    pivot[id] = new T.Vector3().setFromMatrixPosition(node.matrixWorld);
  });
  const skeleton = new T.Skeleton(nodes);
  const tissue = [], painters = [];

  // Precompute local masks. A shared long bone may be highlighted at
  // either joint, or at both. Nothing is painted in screen coordinates.
  function mask(mesh,ids,weight,base) {
    const g = mesh.geometry, p = g.attributes.position, pt = new T.Vector3();
    const masks = ids.map(id => {
      const w = new Float32Array(p.count);
      for (let i=0;i<p.count;i++) {
        pt.fromBufferAttribute(p,i);
        if (base===bone) pt.applyMatrix4(mesh.matrixWorld);
        w[i] = weight(id,pt);
      }
      return w;
    });
    let previous = "";
    mesh.material.color.copy(base);
    painters.push(active => {
      const keys = ids.filter(id=>active.has(id)), key = keys.join();
      if (key===previous) return;
      previous = key;
      const mat = mesh.material;
      if (mat.vertexColors !== Boolean(key)) {
        mat.vertexColors = Boolean(key);
        mat.needsUpdate = true;
      }
      if (!key) { mat.color.copy(base); return; }
      mat.color.set(0xffffff);
      const layers = keys.map(id=>masks[ids.indexOf(id)]);
      const c = new T.Color();
      const colors = g.getAttribute("color") ?? new T.Float32BufferAttribute(new Float32Array(p.count*3),3);
      for (let i=0;i<p.count;i++) {
        let strength = 0;
        for (const layer of layers) strength = Math.max(strength,layer[i]);
        c.copy(base).lerp(red,strength).toArray(colors.array,3*i);
      }
      g.setAttribute("color",colors);
      colors.needsUpdate = true;
    });
  }
  function nearby(id,pt) {
    const radius = id.startsWith("elbow") ? .067 : .10;
    return 1-smooth(pt.distanceTo(pivot[id]),radius,radius+.044);
  }
  for (const m of meshes) {
    const ids = regions.filter(id=>PAIN_REGIONS[id].bones.includes(m.name));
    if (!ids.length) {
      m.material.color.copy(bone);
    } else if (/^(humerus|ulna|radius|pelvis|femur|tibia|fibula)_/.test(m.name)) {
      mask(m,ids,nearby,bone);
    } else {
      painters.push(active => {
        const on = ids.some(id=>active.has(id));
        m.material.color.copy(on ? red : bone);
        m.material.emissive.set(on ? 0x630515 : 0);
      });
    }
  }

  function attach(model) {
    model.traverse(src => {
      if (!src.isMesh) return;
      const [group,side] = src.name.split("_"), s = "_"+side;
      // Blend neighbouring joint transforms across the bend, with a wider
      // transition at the waist. The end links and palm travel with the rig.
      const chain = group==="arm" ? ["shoulder_girdle","shoulder"+s,"elbow"+s,"wrist"+s]
        : group==="leg" ? ["pelvis","hip"+s,"knee"+s,"ankle"+s]
        : ["skull","C7","T12","pelvis"];
      const g = src.geometry, p = g.attributes.position;
      const joints = new Uint16Array(4*p.count), weights = new Float32Array(4*p.count);
      const children = chain.slice(1);
      for (let i=0;i<p.count;i++) {
        let parent = chain[0];
        joints[4*i] = index[parent];
        weights[4*i] = 1;
        for (const child of children) {
          const at = group==="torso" ? parent : child;
          const h = pivot[at].y, r = at==="T12" ? .14 : at.startsWith("hip") ? .10 : .048;
          // The inner attachment stays on the clavicle as the outer
          // deltoid turns with the arm during an overhead stroke.
          const inward = at==="shoulder"+s ? .75*(Math.abs(pivot[at].x)-Math.abs(p.getX(i))) : 0;
          const w = 1-smooth(p.getY(i)+inward,h-r,h+r);
          if (!w) break;
          joints[4*i] = index[parent];
          joints[4*i+1] = index[child];
          weights[4*i] = 1-w;
          weights[4*i+1] = w;
          parent = child;
        }
      }
      g.setAttribute("skinIndex",new T.BufferAttribute(joints,4));
      g.setAttribute("skinWeight",new T.BufferAttribute(weights,4));
      const m = new T.SkinnedMesh(g,new T.MeshStandardMaterial({
        roughness:.63,transparent:true,opacity:.76,depthWrite:true,
      }));
      m.name = src.name;
      m.bind(skeleton,new T.Matrix4());
      m.frustumCulled = false;
      body.add(m);
      tissue.push(m);
      src.material.dispose();

      const ids = group==="torso" ? ["shoulder"+s,"hip"+s]
        : group==="leg" ? ["hip"+s,"knee"+s] : ["shoulder"+s,"elbow"+s];
      mask(m,ids,nearby,muscle);
    });
  }
  function paint(active,upper,show) {
    for (const m of tissue) m.visible = show && !(upper && m.name.startsWith("leg"));
    for (const fn of painters) fn(active);
  }
  return {attach,paint,dispose:()=>skeleton.dispose()};
}
