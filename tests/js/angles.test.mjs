import test from "node:test";
import assert from "node:assert/strict";
import { computeMetrics, correctedLandmarks } from "../../spine_service/static/body/angles.js";

const rad = d => d * Math.PI / 180;
const close = (a,b,tol=.01) => assert.ok(Number.isFinite(a) && Math.abs(a-b)<tol, `${a} != ${b}`);
function front() {
  const lm = Array.from({length:33},()=>({x:.5,y:.5,z:0,visibility:1}));
  for (const [i,x,y] of [[0,.5,.1],[7,.53,.13],[8,.47,.13],[11,.65,.25],[12,.35,.25],
    [13,.65,.4],[14,.35,.4],[15,.65,.55],[16,.35,.55],[23,.6,.5],[24,.4,.5],
    [25,.6,.7],[26,.4,.7],[27,.6,.9],[28,.4,.9],[29,.6,.91],[30,.4,.91],[31,.62,.93],[32,.38,.93]]) Object.assign(lm[i],{x,y});
  return lm;
}
test("valgus sign is medial-positive on both unmirrored legs",()=>{
  const lm=front(); lm[25].x-=.04; lm[26].x+=.04;
  const m=computeMetrics(lm,null,1), expected=2*Math.atan(.04/.2)*180/Math.PI;
  close(m.knee_valgus_L,expected); close(m.knee_valgus_R,expected);
  lm[25].x+=.08; lm[26].x-=.08;
  assert.ok(computeMetrics(lm,null,1).knee_valgus_L<0);
  assert.ok(computeMetrics(lm,null,1).knee_valgus_R<0);
});
test("valgus corrects pixel aspect and is scale invariant",()=>{
  const lm=front();lm[25].x-=.04;
  const squashed=lm.map(p=>({...p,x:p.x/2}));
  close(computeMetrics(lm,null,1).knee_valgus_L,computeMetrics(squashed,null,2).knee_valgus_L);
});
test("world flexion uses all three dimensions and a straight limb is zero",()=>{
  const lm=front(),world=front();
  world[23]={x:0,y:0,z:0};world[25]={x:0,y:1,z:0};world[27]={x:0,y:1,z:1};
  close(computeMetrics(lm,world,1).knee_flex_L,90);
  world[27]={x:0,y:2,z:0};close(computeMetrics(lm,world,1).knee_flex_L,0);
  assert.equal(computeMetrics(lm,null,1).knee_flex_L,undefined);
});
test("side extension and neck signs follow the facing direction",()=>{
  const lm=front();
  for(const i of [11,12])Object.assign(lm[i],{x:.45,y:.25});
  for(const i of [23,24])Object.assign(lm[i],{x:.5,y:.5});
  for(const i of [7,8])Object.assign(lm[i],{x:.5,y:.15});
  lm[0].x=.55;
  const m=computeMetrics(lm,null,1);
  close(m.trunk_ext,Math.atan(.05/.25)*180/Math.PI);
  close(m.neck_fwd,Math.atan(.05/.1)*180/Math.PI);close(m.cva,90-m.neck_fwd);
  const mirrored=lm.map(p=>({...p,x:1-p.x}));
  close(computeMetrics(mirrored,null,1).trunk_ext,m.trunk_ext);
  close(computeMetrics(mirrored,null,1).cva,m.cva);
});
test("front tilt signs follow anatomical left",()=>{
  const lm=front();lm[11].y-=.03;lm[23].y+=.02;
  const m=computeMetrics(lm,null,1); assert.ok(m.shoulder_tilt>0 && m.pelvis_drop>0);
});
test("low visibility, nonfinite and degenerate landmarks omit metrics",()=>{
  const lm=front(),world=front();lm[25].visibility=.49;
  let m=computeMetrics(lm,world,1);assert.equal(m.knee_flex_L,undefined);assert.equal(m.knee_valgus_L,undefined);
  lm[26].x=NaN;m=computeMetrics(lm,world,1);assert.equal(m.knee_valgus_R,undefined);
  assert.ok(Object.values(m).every(Number.isFinite));
  assert.deepEqual(computeMetrics(null,null,1),{});
});
test("good-form knee outline reaches targets without mutating source",()=>{
  for(const side of ["L","R"]) {
    const lm=front(),k=side==="L"?25:26;lm[k].x+=(side==="L"?-.04:.04);
    const saved=structuredClone(lm), result=correctedLandmarks(lm,{["knee_valgus_"+side]:5});
    close(computeMetrics(result,null,1)["knee_valgus_"+side],5,1);
    assert.deepEqual(lm,saved);
  }
});
test("good-form side outline reaches trunk target",()=>{
  const lm=front();
  for(const i of [11,12])Object.assign(lm[i],{x:.45,y:.25});
  for(const i of [23,24])Object.assign(lm[i],{x:.5,y:.5});
  for(const i of [7,8])Object.assign(lm[i],{x:.45,y:.13});lm[0].x=.5;
  const fixed=correctedLandmarks(lm,{trunk_ext:5});
  close(computeMetrics(fixed,null,1).trunk_ext,5,1);
});

