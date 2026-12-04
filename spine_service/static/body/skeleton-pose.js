// Degrees in the contract frame. Ratios, cadence and timing have no unique joint rotation.
// knee_flex / valgus -> knee[x/y]; hip_flex -> hip[x]; ankle_roll -> ankle[y];
// shoulder_elev -> shoulder[y]; elbow_flex -> elbow[x]; pelvis_drop -> pelvis[z];
// shoulder_tilt -> -shoulder_girdle[z]; trunk_ext / lat -> -x / +z shared by L1–5 and T10–12;
// neck_fwd -> +x shared by C1–7 (90 - cva when neck_fwd is unavailable).
import { NECK_IDS } from "../scan/spinemap.js";

const TRUNK = ["L1","L2","L3","L4","L5","T10","T11","T12"];
const axes = {
  knee_flex: ["knee",0], knee_valgus: ["knee",1], hip_flex: ["hip",0],
  ankle_roll: ["ankle",1], shoulder_elev: ["shoulder",1], elbow_flex: ["elbow",0],
};
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const copy = pose => Object.fromEntries(Object.entries(pose).map(([k,v]) => [k, [...v]]));

function mapped(metric, value) {
  if (!Number.isFinite(value)) return [];
  const pair = /^(.+)_([LR])$/.exec(metric);
  if (pair && Object.hasOwn(axes, pair[1])) {
    const [joint, axis] = axes[pair[1]];
    return [[joint + "_" + pair[2], axis, value]];
  }
  if (metric === "pelvis_drop") return [["pelvis", 2, value]];
  if (metric === "shoulder_tilt") return [["shoulder_girdle", 2, -value]];
  if (metric === "trunk_ext") return TRUNK.map(id => [id, 0, -value / TRUNK.length]);
  if (metric === "trunk_lat") return TRUNK.map(id => [id, 2, value / TRUNK.length]);
  if (metric === "neck_fwd" || metric === "cva") {
    const lean = metric === "cva" ? 90 - value : value;
    return NECK_IDS.map(id => [id, 0, lean / NECK_IDS.length]);
  }
  return [];
}

export function poseFromMetrics(metrics = {}) {
  const pose = {};
  for (const [key, value] of Object.entries(metrics)) {
    if (key === "cva" && Number.isFinite(metrics.neck_fwd)) continue;
    for (const [id, axis, angle] of mapped(key,value)) (pose[id] ??= [0,0,0])[axis] = angle;
  }
  return pose;
}

export function correctedPose(pose = {}, flags = []) {
  const out = copy(pose);
  for (const { metric, value, threshold, side, unit } of flags) {
    if (!Number.isFinite(value) || !Number.isFinite(threshold) || unit?.includes("%")) continue;
    if (metric?.startsWith("abs:")) {
      for (const [id,axis,angle] of mapped(metric.slice(4),threshold)) {
        if (out[id]) out[id][axis] = clamp(out[id][axis],-Math.abs(angle),Math.abs(angle));
      }
      continue;
    }
    if (metric?.startsWith("diff:")) {
      const base = metric.slice(5);
      if (!Object.hasOwn(axes,base) || !["L","R"].includes(side)) continue;
      const [joint,axis] = axes[base], lower = out[joint+"_"+side];
      const other = out[joint+"_"+(side==="L"?"R":"L")];
      if (other && lower) lower[axis] = Math.max(lower[axis],other[axis]-threshold);
      continue;
    }
    // Absolute-magnitude screens retain the measured direction on correction.
    const bound = value < 0 && threshold > 0 ? -threshold : threshold;
    for (const [id,axis,angle] of mapped(metric,bound)) if (out[id]) out[id][axis] = angle;
  }
  return out;
}

export function lerpPose(a = {}, b = {}, t = 0) {
  t = clamp(t,0,1);
  if (t === 0 || t === 1) return copy(t === 0 ? a : b);
  const out = {};
  for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) {
    out[id] = [0,1,2].map(i => (1-t)*(a[id]?.[i] ?? 0) + t*(b[id]?.[i] ?? 0));
  }
  return out;
}

// Convert anatomical axes to model-space Euler degrees. Caps are drawing limits only.
export function rotationDegrees(joint, angles = [], scale = 1) {
  const [x,y,z] = [0,1,2].map(i => Number.isFinite(angles[i]) ? angles[i]*scale : 0);
  const [name,side] = joint.split("_");
  const s = side === "R" ? -1 : 1;
  if (name === "knee") return [clamp(x,0,145), 0, s*clamp(y,-30,30)];
  if (name === "hip") return [-clamp(x,-30,125), s*clamp(z,-55,55), s*clamp(y,-35,80)];
  if (name === "ankle") return [-clamp(x,-50,35), 0, s*clamp(y,-30,40)];
  if (name === "shoulder" && side !== "girdle") return [-clamp(x,-50,175), s*clamp(z,-90,90), s*clamp(y,-25,175)];
  if (name === "elbow") return [-clamp(x,0,145), 0, 0];
  const cap = joint.startsWith("C") ? 10 : /^[TL]\d+$/.test(joint) ? 6 : 40;
  return [clamp(x,-cap,cap),clamp(y,-cap,cap),-clamp(z,-cap,cap)];
}

// The same world-space primitives drive the rendered geometry and the coverage test.
// Joints are ordered parent-first. Mesh vertices are rebased to their owning joint at build time.
export function proceduralRig() {
  const joints = [], parts = [];
  const joint = (id,parent,at) => { joints.push({id,parent,at}); return id; };
  const part = (id,joint,...shapes) => parts.push({id,joint,shapes});
  const egg = (at,size,tilt = 0) => ({type:"egg",at,size,tilt});
  const box = (at,size) => ({type:"box",at,size});
  const rod = (a,b,r1,r2 = r1) => ({type:"rod",a,b,r1,r2});
  const tube = (points,r) => ({type:"tube",points,r});
  const longBone = (a,b,shaft,width) => [
    rod(a,b,shaft*1.15,shaft), egg(a,[width,width*0.82,width*0.92]), egg(b,[width*1.04,width*0.76,width*0.91]),
  ];

  joint("pelvis",null,[0,0.94,-0.018]);
  joint("sacrum","pelvis",[0,0.96,-0.042]);
  part("sacrum","sacrum",egg([0,.954,-.05],[.049,.055,.023]));
  part("coccyx","sacrum",rod([0,.92,-.055],[0,.881,-.037],.014,.005));
  let parent = "sacrum";
  for (const [region,count,base,step,width] of [["L",5,1,.042,.038],["T",12,1.205,.024,.029],["C",7,1.49,.02,.022]]) {
    for (let i=0;i<count;i++) {
      const y = base+i*step, z = -.045 + .014*Math.sin((y-1)*13 + .6);
      const id = region+(count-i);
      joint(id,parent,[0,y-step*.42,z]);
      part(id,id,rod([0,y-step*.36,z],[0,y+step*.36,z],width*.8,width*.85),
        egg([0,y,z-.013],[width*1.24,step*.24,width*.54]),
        rod([0,y,z-.012],[0,y-.007,z-width*1.45],width*.3,.004));
      parent=id;
    }
  }
  joint("skull","C1",[0,1.62,-.025]);
  part("skull","skull",egg([0,1.724,-.007],[.0774,.083,.09]),
    egg([0,1.692,.047],[.061,.027,.042]), rod([0,1.703,.069],[0,1.669,.09],.009,.008),
    ...[-1,1].flatMap(s => [egg([s*.043,1.676,.054],[.022,.012,.024]),
      rod([s*.049,1.671,.052],[s*.025,1.654,.068],.009,.011)]));
  part("mandible","skull",box([0,1.635,.05],[.051,.016,.025]),
    ...[-1,1].map(s=>tube([[s*.016,1.634,.057],[s*.042,1.638,.038],[s*.052,1.651,.012],[s*.052,1.669,.005]],.0085)));

  joint("shoulder_girdle","T1",[0,1.452,-.036]);
  part("sternum","T6",egg([0,1.337,.082],[.019,.091,.011],-.03));
  for (const [side,s] of [["L",1],["R",-1]]) {
    const name = id => id+"_"+side;
    const p = (x,y,z=0) => [s*x,y,z];
    const hip=p(.10,.92), knee=p(.088,.50,.002), ankle=p(.08,.085,-.008);
    const shoulder=p(.19,1.43), elbow=p(.21,1.13,-.003), wrist=p(.23,.885,.011);
    joint(name("hip"),"pelvis",hip);
    joint(name("knee"),name("hip"),knee);
    joint(name("ankle"),name("knee"),ankle);
    joint(name("clavicle"),"shoulder_girdle",p(.018,1.433,.052));
    joint(name("scapula"),name("clavicle"),p(.145,1.446,-.038));
    joint(name("shoulder"),name("scapula"),shoulder);
    joint(name("elbow"),name("shoulder"),elbow);
    joint(name("wrist"),name("elbow"),wrist);
    part(name("pelvis"),"pelvis",egg(p(.069,.979,-.031),[.054,.077,.026],s*-.45),
      tube([p(.091,.955),p(.095,.917),p(.061,.875,.025),p(.023,.871,.032),p(.009,.901,.036)],.014));
    part(name("femur"),name("hip"),...longBone(p(.115,.871),knee,.016,.028),
      rod(hip,p(.117,.867),.021,.018),egg(hip,[.023,.022,.022]));
    part(name("tibia"),name("knee"),...longBone(p(.085,.474),ankle,.0135,.022));
    part(name("fibula"),name("knee"),...longBone(p(.111,.466,-.008),p(.102,.081,-.014),.006,.009));
    part(name("patella"),name("knee"),egg(p(.088,.498,.045),[.019,.025,.011]));
    const foot = [egg(p(.081,.052,-.016),[.029,.038,.041]),egg(p(.08,.044,.024),[.033,.024,.035])];
    const hand = [egg(p(.23,.869,.011),[.026,.015,.013])];
    for (let i=0;i<5;i++) {
      const toe=.061+i*.011, tip=.154-i*.006;
      foot.push(rod(p(.066+i*.007,.04,.035),p(toe,.023,.103),.007,.0055),
        rod(p(toe,.022,.108),p(toe+.002,.015,tip),.006,.004));
      const finger=.207+i*.011;
      const end=i===0?.794:.733+Math.abs(i-2)*.011;
      hand.push(rod(p(.216+i*.007,.859,.012),p(finger,.812,.015),.0045,.004),
        rod(p(finger,.808,.015),p(finger-.001,end+.018,.02),.004,.003),
        rod(p(finger-.001,end+.015,.02),p(finger,end,.026),.003,.002));
    }
    part(name("foot"),name("ankle"),...foot);
    part(name("hand"),name("wrist"),...hand);
    part(name("clavicle"),name("clavicle"),tube([p(.014,1.432,.064),p(.06,1.449,.044),p(.12,1.451,.024),p(.175,1.445,-.005)],.009));
    part(name("scapula"),name("scapula"),egg(p(.121,1.393,-.071),[.045,.066,.013],s*-.38),
      rod(p(.10,1.415,-.081),p(.17,1.438,-.018),.009,.011));
    part(name("humerus"),name("shoulder"),...longBone(shoulder,elbow,.012,.021));
    part(name("ulna"),name("elbow"),...longBone(p(.203,1.125,-.006),p(.216,.888,.009),.006,.009));
    part(name("radius"),name("elbow"),...longBone(p(.219,1.113,.005),p(.24,.89,.016),.007,.01));
    const ribs=[];
    for (let i=0;i<12;i++) {
      const y=1.446-i*.022, w=.075+.068*Math.sin((i+1)/14*Math.PI);
      const stop=i<7?Math.PI*.96:Math.PI*(.91-(i-7)*.084);
      const points=Array.from({length:13},(_,j)=>{
        const a=stop*j/12;
        return p(.013+w*Math.sin(a), y-.032*(1-Math.cos(a))+.008*Math.sin(a), -.041+.059*(1-Math.cos(a)));
      });
      ribs.push(tube(points,.0052));
    }
    part(name("ribs"),"T6",...ribs);
  }
  return {joints,parts};
}
