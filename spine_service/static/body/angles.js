// MediaPipe RAW image coordinates: anatomical left is on image right in a front view.
// World angles use 3D vectors; planar proxies use aspect-corrected image coordinates.
// Metrics with missing, occluded or degenerate inputs are omitted, never guessed as zero.
import { analyzePose } from "../scan/protocol.js";
const DEG = 180 / Math.PI, EPS = 1e-8;
export const SIDES = { L: { sh:11, el:13, wr:15, hip:23, knee:25, ank:27, heel:29, toe:31, ear:7 },
                       R: { sh:12, el:14, wr:16, hip:24, knee:26, ank:28, heel:30, toe:32, ear:8 } };
const sub=(a,b)=>[a.x-b.x,a.y-b.y,(a.z??0)-(b.z??0)];
const norm=v=>Math.hypot(...v);
const usable=p=>p && [p.x,p.y].every(Number.isFinite) && (p.visibility??1)>=.5;
const valid=(lm,ids)=>ids.every(i=>usable(lm?.[i]));
const midpoint=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2,z:((a.z??0)+(b.z??0))/2});
function angle(a,b) {
  const n=norm(a)*norm(b); if(n<EPS || !Number.isFinite(n))return undefined;
  return Math.acos(Math.max(-1,Math.min(1,a.reduce((s,v,i)=>s+v*b[i],0)/n)))*DEG;
}
function face(lm) {
  const ears=[7,8].filter(i=>usable(lm?.[i])).sort((a,b)=>(lm[b].visibility??1)-(lm[a].visibility??1));
  if(!usable(lm?.[0]) || !ears.length)return null;
  const ear=lm[ears[0]],dx=lm[0].x-ear.x;
  return Math.abs(dx)>EPS?{sign:Math.sign(dx),ear}:null;
}
function jointAngles(lm, world) {
  const out = {};
  for (const [side, s] of Object.entries(SIDES)) {
    for (const [name, ids, invert] of [
      ["knee_flex", [s.hip, s.knee, s.ank], true], ["hip_flex", [s.sh, s.hip, s.knee], true],
      ["elbow_flex", [s.sh, s.el, s.wr], true], ["shoulder_elev", [s.hip, s.sh, s.el], false],
    ]) {
      if (!valid(lm, ids) || !valid(world, ids) || !ids.every(i => Number.isFinite(world[i].z))) continue;
      const [a, b, c] = ids.map(i => world[i]);
      const v = angle(sub(a, b), sub(c, b));
      if (Number.isFinite(v)) out[name + "_" + side] = invert ? 180 - v : v;
    }
  }
  return out;
}

// Free movement uses 3D estimates without assuming a front view, a side view or a standing pose.
export function movementAngles(lm, world) {
  if (!lm || !world) return {};
  const visible = lm.map(p => p && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1 ? p : null);
  const out = jointAngles(visible, world);
  const core = [11, 12, 23, 24];
  if (valid(visible, core) && valid(world, core) && core.every(i => Number.isFinite(world[i].z))) {
    const torso = sub(midpoint(world[11], world[12]), midpoint(world[23], world[24]));
    const lean = angle(torso, [0, -1, 0]);
    if (Number.isFinite(lean)) out.torso_lean = lean;
  }
  return out;
}

export function computeMetrics(lm, world, aspect=4/3) {
  if(!Array.isArray(lm)||lm.length<33||!Number.isFinite(aspect)||aspect<=0)return {};
  const p=lm.map(v=>v?{...v,x:v.x*aspect,z:0}:v), out=jointAngles(p,world);
  const view=analyzePose(lm.map(v=>usable(v)?v:{x:0,y:0,visibility:0}),aspect);
  const put=(k,v)=>{if(Number.isFinite(v))out[k]=v;};
  for(const [side,s] of Object.entries(SIDES)){
    const other=SIDES[side==="L"?"R":"L"];
    if(view.front&&valid(p,[s.hip,s.knee,s.ank,other.hip])){
      const h=p[s.hip],k=p[s.knee],a=p[s.ank],bend=angle(sub(h,k),sub(a,k));
      if(bend!==undefined && Math.abs(a.y-h.y)>EPS) {
        const lineX=h.x+(a.x-h.x)*(k.y-h.y)/(a.y-h.y);
        const medial=Math.sign(p[other.hip].x-h.x);
        if(medial)put("knee_valgus_"+side,(180-bend)*Math.sign((k.x-lineX)*medial));
      }
    }
    if(valid(p,[s.sh,s.hip,s.wr])){
      const torso=norm(sub(p[s.sh],p[s.hip]));
      if(torso>EPS)put("wrist_height_"+side,(p[s.sh].y-p[s.wr].y)/torso);
    }
    if(view.front&&valid(p,[s.knee,s.ank,s.heel,s.toe,other.hip,s.hip])){
      // Frontal heel-to-forefoot deviation from the shin axis: only an inversion proxy.
      // A monocular pose model cannot measure the sole's true roll; rules cap confidence.
      const foot=sub(p[s.toe],p[s.heel]),shin=sub(p[s.ank],p[s.knee]);
      if(norm(foot)>EPS && norm(shin)>EPS) {
        const medial=Math.sign(p[other.hip].x-p[s.hip].x);
        put("ankle_roll_"+side,medial*Math.atan2(foot[0]*shin[1]-foot[1]*shin[0],
          foot[0]*shin[0]+foot[1]*shin[1])*DEG);
      }
    }
  }
  if(valid(p,[11,12,23,24])){
    const sh=midpoint(p[11],p[12]),hip=midpoint(p[23],p[24]);
    const anatomicalLeft=Math.sign(p[23].x-p[24].x);
    const torso=norm(sub(sh,hip)),facing=face(p);
    if(torso>EPS){
      if(view.front&&anatomicalLeft)put("trunk_lat",anatomicalLeft*Math.atan2(sh.x-hip.x,hip.y-sh.y)*DEG);
      if(view.side&&view.headAhead&&facing){
        put("trunk_ext",-facing.sign*Math.atan2(sh.x-hip.x,hip.y-sh.y)*DEG);
        const neck=sub(facing.ear,sh);
        if(norm(neck)>EPS){
          const forward=facing.sign*Math.atan2(neck[0],-neck[1])*DEG;
          put("neck_fwd",forward);put("cva",90-forward);
        }
      }
    }
    const sw=Math.abs(p[11].x-p[12].x),hw=Math.abs(p[23].x-p[24].x);
    if(view.front&&sw>EPS)put("shoulder_tilt",Math.atan2(p[12].y-p[11].y,sw)*DEG);
    if(view.front&&hw>EPS)put("pelvis_drop",Math.atan2(p[23].y-p[24].y,hw)*DEG);
  }
  return out;
}

// Optional aspect is backward-compatible with the two-argument contract.
// The outline edits image geometry only; it is never reused as a measured world pose.
export function correctedLandmarks(lm,targets={},aspect=1){
  if(!Array.isArray(lm))return [];
  const out=lm.map(p=>({...p}));
  const point=i=>({x:out[i].x*aspect,y:out[i].y});
  const rotate=(ids,pivot,delta)=>{
    const c=Math.cos(delta),s=Math.sin(delta);
    for(const i of ids)if(usable(out[i])){
      const dx=out[i].x*aspect-pivot.x,dy=out[i].y-pivot.y;
      out[i].x=(pivot.x+dx*c-dy*s)/aspect;out[i].y=pivot.y+dx*s+dy*c;
    }
  };
  for(const [metric,left,right,ids,dySign] of [
    ["shoulder_tilt",11,12,Array.from({length:23},(_,i)=>i),-1],
    ["pelvis_drop",23,24,Array.from({length:10},(_,i)=>i+23),1]
  ]){
    if(!Number.isFinite(targets[metric])||!valid(out,[left,right]))continue;
    const l=point(left),r=point(right),a=targets[metric]/DEG;
    const desired=Math.atan2(dySign*Math.sin(a),Math.sign(l.x-r.x)*Math.cos(a));
    rotate(ids,midpoint(l,r),desired-Math.atan2(l.y-r.y,l.x-r.x));
  }
  for(const [side,s] of Object.entries(SIDES)){
    const elevation=targets["shoulder_elev_"+side];
    if(Number.isFinite(elevation)&&valid(out,[s.sh,s.el,s.hip])){
      const sh=point(s.sh),el=point(s.el),hip=point(s.hip),other=SIDES[side==="L"?"R":"L"];
      const sign=Math.sign(out[s.hip].x-out[other.hip]?.x)||(side==="L"?1:-1);
      rotate([s.el,s.wr,s.wr+2,s.wr+4,s.wr+6],sh,
        Math.atan2(hip.y-sh.y,hip.x-sh.x)-sign*Math.max(0,Math.min(180,elevation))/DEG-Math.atan2(el.y-sh.y,el.x-sh.x));
    }
    const value=targets["knee_valgus_"+side],other=SIDES[side==="L"?"R":"L"];
    if(!Number.isFinite(value)||!valid(out,[s.hip,s.knee,s.ank,other.hip]))continue;
    const h=point(s.hip),k=point(s.knee),a=point(s.ank);
    const medial=Math.sign(point(other.hip).x-h.x);
    const desired=Math.atan2(k.y-h.y,k.x-h.x)+medial*value/DEG;
    rotate([s.ank,s.heel,s.toe],k,desired-Math.atan2(a.y-k.y,a.x-k.x));
  }
  if(Number.isFinite(targets.trunk_ext)&&valid(out,[11,12,23,24])){
    const f=face(out),hip=midpoint(point(23),point(24)),sh=midpoint(point(11),point(12));
    if(f)rotate(Array.from({length:23},(_,i)=>i),hip,
      Math.atan2(-Math.cos(targets.trunk_ext/DEG),-f.sign*Math.sin(targets.trunk_ext/DEG))
      -Math.atan2(sh.y-hip.y,sh.x-hip.x));
  }
  const neck=Number.isFinite(targets.neck_fwd)?targets.neck_fwd:Number.isFinite(targets.cva)?90-targets.cva:undefined;
  if(Number.isFinite(neck)&&valid(out,[11,12])){
    const f=face(out),sh=midpoint(point(11),point(12));
    if(f){
      const ear={x:f.ear.x*aspect,y:f.ear.y};
      rotate(Array.from({length:11},(_,i)=>i),sh,
        Math.atan2(-Math.cos(neck/DEG),f.sign*Math.sin(neck/DEG))-Math.atan2(ear.y-sh.y,ear.x-sh.x));
    }
  }
  if(Number.isFinite(targets.overstride)&&valid(out,[23,24,27,28])){
    const f=face(out),hip=midpoint(point(23),point(24)),ank=midpoint(point(27),point(28));
    const leg=Math.hypot(hip.x-ank.x,hip.y-ank.y);
    if(f&&leg>EPS)for(const s of Object.values(SIDES))if(valid(out,[s.heel,s.hip])){
      const dx=(point(s.hip).x+f.sign*targets.overstride*leg-point(s.heel).x)/aspect;
      for(const i of [s.ank,s.heel,s.toe])if(usable(out[i]))out[i].x+=dx;
    }
  }
  return out;
}

