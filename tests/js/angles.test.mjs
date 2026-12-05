import test from "node:test";
import assert from "node:assert/strict";
import { computeMetrics, correctedLandmarks, movementAngles } from "../../spine_service/static/body/angles.js";
import { createMovementCheck, demoMovement, positionHighlight } from "../../spine_service/static/body/movement.js";
import { initialFocus, keyPoses, poseDescription } from "../../spine_service/static/body/motion-clip.js";
import { generateSkeletons, stageCost } from "../../spine_service/static/body/hi3d-poses.js";

const rad = d => d * Math.PI / 180;
const close = (a,b,tol=.01) => assert.ok(Number.isFinite(a) && Math.abs(a-b)<tol, `${a} != ${b}`);
function front() {
  const lm = Array.from({length:33},()=>({x:.5,y:.5,z:0,visibility:1}));
  for (const [i,x,y] of [[0,.5,.1],[7,.53,.13],[8,.47,.13],[11,.65,.25],[12,.35,.25],
    [13,.65,.4],[14,.35,.4],[15,.65,.55],[16,.35,.55],[23,.6,.5],[24,.4,.5],
    [25,.6,.7],[26,.4,.7],[27,.6,.9],[28,.4,.9],[29,.6,.91],[30,.4,.91],[31,.62,.93],[32,.38,.93]]) Object.assign(lm[i],{x,y});
  return lm;
}
test("free movement measures a turned, leaning person independently for each visible joint", () => {
  const lm = front(), world = front();
  lm[11].x = lm[12].x;
  world[11].z = world[12].z = 0.25;
  world[27] = { ...world[25], z: 0.2 };
  lm[28].y = 1.2;
  lm[15].visibility = 0.1;
  const angles = movementAngles(lm, world);
  close(angles.torso_lean, 45);
  close(angles.knee_flex_L, 90);
  assert.equal(angles.knee_flex_R, undefined);
  assert.equal(angles.elbow_flex_L, undefined);
  assert.ok(Number.isFinite(angles.elbow_flex_R));
  assert.deepEqual(movementAngles(lm, null), {});
});

test("free movement summarizes a single bend without reps and excludes spikes and tracking gaps", () => {
  const check = createMovementCheck(true);
  const lm = front(), world = front();
  lm[28].visibility = 0;
  const push = t => check.push({ t, lm, world });
  for (let t = 0; t <= 700; t += 100) {
    world[27].y = t === 300 ? 0.5 : 0.9;
    push(t);
  }
  assert.deepEqual(check.ranges, {});
  assert.deepEqual(check.push({ t: 800, lm: [], world: null }), {});
  world[27] = { ...world[25], z: 0.2 };
  assert.deepEqual(push(5000), {});
  for (let t = 5100; t <= 5700; t += 100) push(t);
  assert.deepEqual(check.ranges.knee_flex_L, { min: 0, max: 90, ms: 1000 });
  assert.equal(check.ranges.knee_flex_R, undefined);
  assert.deepEqual(push(5700), {});
  const { frames } = check.result().clip;
  assert.ok(frames.at(-1).t <= 700);
  assert.ok(frames.every(f => !f.points[28]));
});

test("key poses detect whole-body travel and never use points after four seconds", () => {
  const check = createMovementCheck(true);
  const world = front();
  for (let t = 0; t <= 18000; t += 25) {
    const travel = t < 4000 ? .2 * t / 3950 : -.3;
    const lm = world.map(p => ({...p, x:p.x + travel}));
    check.push({t, lm, world});
  }
  const {frames} = check.result().clip;
  assert.ok(frames.at(-1).t < 4000);
  assert.ok(frames.length <= 80);
  close(frames.at(-1).points[23][0] - frames[0].points[23][0], .2);
  const poses = keyPoses({frames});
  assert.equal(poses.length,3);
  assert.ok(poses[0].t < poses[1].t && poses[1].t < poses[2].t && poses[2].t < 4000);
  assert.deepEqual(Object.keys(frames[0]).sort(), ["image","points","t"]);
  assert.deepEqual(keyPoses(null),[]);
});

test("demo angle summary and 3D replay describe the same left arm lift", () => {
  const {ranges,clip,projected} = demoMovement(true);
  assert.deepEqual(projected.shoulder_elev_L, ranges.shoulder_elev_L);
  assert.equal(initialFocus(clip),"arm_L");
  const poses = keyPoses(clip);
  assert.ok(poses.some(f => f.points[15][1] > f.points[11][1]));
  assert.ok(poseDescription(poses[0]).includes("Left upper arm"));
  assert.equal(poseDescription(poses[0]),poseDescription({...poses[0],age:15,pain:"arm"}));
  assert.ok(ranges.shoulder_elev_L.max - ranges.shoulder_elev_L.min > 125);
  const low = clip.frames[0].points, high = clip.frames[30].points;
  assert.ok(low[15][1] < low[11][1] && high[15][1] > high[11][1]);
  assert.ok(high[16][1] < high[12][1]);
});

test("Hi3D requires three distinct, current quotes within the approved stage and balance", () => {
  const q = [1,2,3].map(id => ({quote_id:String(id), can_submit:true,
    estimated_points:5, available_points:40, expires_at:new Date(Date.now()+60000).toISOString()}));
  assert.equal(stageCost(q,false),15);
  assert.equal(stageCost(q.map(a=>({...a,estimated_points:10})),true),30);
  for (const change of [{quote_id:"2"},{expires_at:"1970-01-01"},{estimated_points:6},
    {estimated_points:"5"},{available_points:14},{can_submit:false}]) {
    assert.throws(()=>stageCost([{...q[0],...change},q[1],q[2]],false));
  }
});

test("a single webcam run generates three skeletons in capture order without further input", async () => {
  const poses = keyPoses(demoMovement(true).clip);
  const calls = [], submissions = [];
  let allowed = true;
  async function request(name,args) {
    calls.push(name);
    if (name === "cuelab_reserve_pose_gif") return {reserved:allowed ? 45 : 0};
    if (name.startsWith("quote")) {
      assert.match(args.prompt,/skeleton/);
      const image = name.includes("image");
      const id = image ? poses.findIndex(p => poseDescription(p) === args.prompt) : args.source_images[0].task_id;
      if (image && id !== 1) assert.equal(args.source_images[0].task_id,"image1");
      return {quote_id:(image ? "image" : "model")+id,can_submit:true,available_points:100,
        estimated_points:image ? 10 : 5,expires_at:new Date(Date.now()+60000).toISOString()};
    }
    submissions.push(args.quote_id);
    return {task_id:args.quote_id,status:"succeeded"};
  }
  const run = () => generateSkeletons(poses,request,()=>{},()=>{});
  const models = await run();
  assert.deepEqual(models.map(m=>m.task_id),["modelimage0","modelimage1","modelimage2"]);
  assert.equal(calls.filter(c=>c === "cuelab_reserve_pose_gif").length,1);
  assert.equal(new Set(submissions).size,6);
  allowed = false;
  await assert.rejects(run(),/reserve/);
  assert.equal(submissions.length,6);
});

test("an isolated hand movement counts even with no angle, and normal checks never collect a replay", () => {
  const normal = createMovementCheck(), test = createMovementCheck(true);
  for (let t = 0; t < 4000; t += 50) {
    const lm = Array(33);
    lm[16] = {x:.4,y:.3,z:0};
    lm[20] = {x:.42, y:.3+.06*Math.cos(t/350),z:0};
    for (const c of [normal,test]) c.push({lm,world:lm,t});
  }
  assert.deepEqual(normal.ranges,{});
  assert.match(positionHighlight(normal.positions),/right hand.*12%.*up and down/);
  assert.equal(normal.result().clip,undefined);
  assert.deepEqual(normal.result().projected,{});
  assert.ok(test.result().clip.frames[0].points[20]);
});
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

test("good-form outline supports shoulder and pelvis levelling",()=>{
  const lm=front();lm[11].y-=.04;lm[23].y+=.03;
  const fixed=correctedLandmarks(lm,{shoulder_tilt:0,pelvis_drop:0});
  const m=computeMetrics(fixed,null,1);
  close(m.shoulder_tilt,0,1);close(m.pelvis_drop,0,1);
});

test("overhead outline rotates each arm about its shoulder",()=>{
  const lm=front(),fixed=correctedLandmarks(lm,{shoulder_elev_L:150,shoulder_elev_R:150});
  for(const [sh,el,hip] of [[11,13,23],[12,14,24]]){
    const a={x:fixed[el].x-fixed[sh].x,y:fixed[el].y-fixed[sh].y};
    const b={x:fixed[hip].x-fixed[sh].x,y:fixed[hip].y-fixed[sh].y};
    close(Math.acos((a.x*b.x+a.y*b.y)/(Math.hypot(a.x,a.y)*Math.hypot(b.x,b.y)))*180/Math.PI,150,1);
  }
});

test("overstride outline places visible heels under hips without changing the input",()=>{
  const lm=front();lm[0].x=.6;lm[29].x=.7;lm[30].x=.7;
  const fixed=correctedLandmarks(lm,{overstride:0});
  close(fixed[29].x,fixed[23].x);close(fixed[30].x,fixed[24].x);
  assert.equal(lm[29].x,.7);
});

test("unavailable camera planes never produce misleading image angles",()=>{
  const lm=front();
  const frontal=computeMetrics(lm,null,1);
  assert.equal(frontal.cva,undefined);assert.equal(frontal.trunk_ext,undefined);
  for(const i of [11,23])lm[i].x=.505;
  for(const i of [12,24])lm[i].x=.495;
  lm[0].x=.55;lm[7].x=lm[8].x=.5;
  const side=computeMetrics(lm,null,1);
  for(const metric of ["knee_valgus_L","knee_valgus_R","ankle_roll_L","shoulder_tilt","pelvis_drop","trunk_lat"])
    assert.equal(side[metric],undefined,metric);
  assert.ok(Number.isFinite(side.cva));
});

