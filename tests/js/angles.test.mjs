import test from "node:test";
import assert from "node:assert/strict";
import { computeMetrics, correctedLandmarks, movementAngles } from "../../spine_service/static/body/angles.js";
import { drawFraming, framingCountdown, framingIssue } from "../../spine_service/static/body/camera.js";
import { areaSummary, createMovementCheck, demoMovement, positionHighlight } from "../../spine_service/static/body/movement.js";
import { attachHands, fitDepth, handAxes, handCoverage, handId, handSide, keyPoses, neighbour, skeletonPoints, viewDirection, frameAt, poseBlends, visibleAreas } from "../../spine_service/static/body/motion-clip.js";

const rad = d => d * Math.PI / 180;
const close = (a,b,tol=.01) => assert.ok(Number.isFinite(a) && Math.abs(a-b)<tol, `${a} != ${b}`);
function front() {
  const lm = Array.from({length:33},()=>({x:.5,y:.5,z:0,visibility:1}));
  for (const [i,x,y] of [[0,.5,.1],[7,.53,.13],[8,.47,.13],[11,.65,.25],[12,.35,.25],
    [13,.65,.4],[14,.35,.4],[15,.65,.55],[16,.35,.55],[23,.6,.5],[24,.4,.5],
    [25,.6,.7],[26,.4,.7],[27,.6,.9],[28,.4,.9],[29,.6,.91],[30,.4,.91],[31,.62,.93],[32,.38,.93]]) Object.assign(lm[i],{x,y});
  return lm;
}
test("jump setup reserves headroom and capture can use that room", () => {
  const lm = front().map(p => ({...p,y:.31+.65*p.y}));
  assert.equal(framingIssue({lm},"jump"),"");
  const jump = lm.map(p => ({...p,y:p.y-.25}));
  assert.match(framingIssue({lm:jump},"jump"),/jump space/);
  assert.equal(framingIssue({lm:jump},"capture"),"");
  assert.match(framingIssue({lm:[]}),/head/);
  for (const [id,patch,hint] of [
    [0,{y:.02},/head/],[23,{visibility:.3},/hips/],[27,{y:1.05},/feet/],
    [15,{x:-.1},/left wrist/],[14,{x:NaN},/right elbow/],[19,{y:-.1},/top/],
  ]) {
    const cropped = lm.map((p,i) => i === id ? {...p,...patch} : p);
    assert.ok(framingIssue({lm:cropped}));
    assert.match(framingIssue({lm:cropped},"capture"),hint);
  }
  lm[29] = null; // The toe can confirm this foot when the heel is occluded.
  assert.equal(framingIssue({lm}),"");
  lm[15].x = .01;
  assert.match(framingIssue({lm},"jump"),/centre/);
  assert.equal(framingIssue({lm},"capture"),"");
});

test("default guide and setup reach all four image edges but still require visible feet", () => {
  const lm = front();
  lm[15].x = 1;
  lm[16].x = 0;
  lm[19].y = 0;
  lm[31].y = 1;
  assert.equal(framingIssue({lm}),"");
  lm[27].y = 1.01;
  assert.match(framingIssue({lm}),/Step back/);
  const boxes = [];
  const ctx = {save(){},restore(){},setLineDash(){},fillRect(){},strokeRect(...rect){boxes.push(rect);}};
  const canvas = {width:800,height:500,getContext:() => ctx};
  drawFraming(canvas,true);
  drawFraming(canvas,true,"jump");
  assert.deepEqual(boxes,[[0,0,800,500],[16,100,768,390]]);
});

test("the countdown restarts on loss of framing or a frozen feed, including at zero", () => {
  const advance = framingCountdown();
  function run(from) {
    for (let t=0;t<5600;t+=100) {
      const n = advance(from+t,"");
      assert.equal(n, t < 600 ? null : 5-Math.floor((t-600)/1000));
    }
  }
  run(0);
  assert.equal(advance(5600,"Feet out"),null);
  run(5700);
  run(13000); // 1.8 seconds without a new frame
  assert.equal(advance(18600,""),0);
});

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
  const poses = keyPoses(clip);
  assert.ok(poses.some(f => f.points[15][1] > f.points[11][1]));
  assert.ok(ranges.shoulder_elev_L.max - ranges.shoulder_elev_L.min > 125);
  const low = clip.frames[0].points, high = clip.frames[30].points;
  assert.ok(low[15][1] < low[11][1] && high[15][1] > high[11][1]);
  assert.ok(high[16][1] < high[12][1]);
});

test("the lifting hand turns from palm to back while the other palm stays forward", () => {
  const {frames} = demoMovement(true).clip;
  const sides = i => [0,1].map(s => handSide(handAxes(frames[i],s)?.facing));
  assert.deepEqual(sides(0),["Palm","Palm"]);
  assert.deepEqual(sides(17),["Edge-on","Palm"]);
  assert.deepEqual(sides(32),["Back","Palm"]);
  assert.deepEqual(sides(60),["Palm","Palm"]);
  assert.match(handCoverage({frames}),/63 replay frames · Left 63 · Right 63/);
});

test("both hands keep 21 distinct points and can close independently", () => {
  const {frames} = demoMovement(true).clip;
  const ids = [0,1].flatMap(s => Array.from({length:21},(_,i) => handId(s,i)));
  assert.equal(new Set(ids).size,42);
  for (const id of ids) assert.ok(frames[32].image[id]);
  const reach = (i,s) => Math.hypot(...viewDirection(frames[i],15+s,handId(s,8)));
  assert.ok(reach(32,0) < .75*reach(0,0));
  close(reach(32,1),reach(0,1));
});

test("a nearby detected hand can recover a weak pose wrist without inventing fingertips", () => {
  const lm = front();
  lm[15].visibility = .3;
  const input = {lm,world:lm};
  const hand = {0:{x:.66,y:.55,z:0},5:{x:.68,y:.61,z:0},17:{x:.64,y:.61,z:0}};
  assert.equal(skeletonPoints(input).points[15],undefined);
  const f = skeletonPoints({...input,readHands:()=>[hand]});
  assert.deepEqual(f.image[15],[.66,-.55]);
  assert.equal(f.points[handId(0,8)],undefined);
  assert.equal(handSide(handAxes(f,0)?.facing),"Palm");
  lm[13].visibility = .1;
  assert.equal(skeletonPoints({...input,readHands:()=>[hand]}).points[15],undefined);
});

test("anatomical wrist matching ignores detector order and rejects occluded or crossed hands", () => {
  const p = (x,y=.5) => ({x,y,z:-.1});
  // Right hand raised with its thumb toward image left = back to camera.
  const hand = {0:p(.2),2:p(.16,.45),5:p(.18,.4),17:p(.22,.4)};
  const fresh = x => ({points:{15:[x,-.5,.2],16:[.4,-.5,.3]},image:{15:[x,-.5],16:[.4,-.5]}});
  const frame = fresh(1.5);
  attachHands(frame,[hand],2);
  close(frame.points[20][2],.3);
  assert.equal(handSide(handAxes(frame,1)?.facing),"Back");
  assert.equal(handSide(handAxes(frame,0)?.facing),"Unclear");
  assert.match(handCoverage({frames:[frame]}),/knuckles visible/);
  assert.match(handCoverage({frames:[{image:{},points:{}}]}),/wrists and elbows/);
  assert.match(handCoverage({frames:[frame],handsUnavailable:true}),/tracker unavailable/);
  for (const [x,hands] of [[.41,[hand]],[1.5,[hand,hand]],[1.5,[{...hand,17:p(-.1)}]],[1.5,[{...hand,5:hand[17]}]]]) {
    const f = fresh(x);
    attachHands(f,hands,2);
    assert.equal(handAxes(f,1),null);
  }
});

test("projection resists excessive depth and playback shares one time between both views", () => {
  close(fitDepth(.6,.8,-2,1),0);
  close(fitDepth(.6,0,-1,1),-.8);
  close(fitDepth(.6,0,0,1),0);
  const frames = [0,60,300].map(t => ({t}));
  assert.deepEqual(neighbour(frames,0,15),[1,.25]);
  assert.deepEqual(neighbour(frames,1,45),[0,.25]);
  assert.deepEqual(neighbour(frames,1,120),[1,0]);
});

function reviewMotion(change,until=2500) {
  const check = createMovementCheck(true);
  for (let t=0; t<until; t+=50) {
    const lm = front();
    change(lm,t);
    check.push({lm,world:lm,t:10000+t});
  }
  return check.result();
}

test("overhead awareness follows the observed side and peak in capture time", () => {
  const {review,clip} = reviewMotion((lm,t) => {
    if (t>=1350 && t<=1500) lm[14].y=.12;
  });
  assert.deepEqual(review.areas.map(a => a.id),["shoulder_R"]);
  const [area] = review.areas;
  assert.ok(area.t>=1350 && area.t<=1500);
  assert.ok(area.angle>150 && !area.projected);
  assert.deepEqual(visibleAreas(review.areas,frameAt(clip.frames,area.t),"upper"),[area]);
  assert.match(areaSummary(review),/Right shoulder/);
  assert.match(areaSummary(review),/Neither study predicts pain/);
  assert.deepEqual(demoMovement(true).review.areas.map(a=>a.id),["shoulder_L"]);
  assert.deepEqual(demoMovement(false).review,demoMovement(true).review);
});

test("upper-body crop reports a camera observation only and leaves missing joints unmarked", () => {
  const {review,clip,ranges} = reviewMotion((lm,t) => {
    lm[23].visibility=lm[24].visibility=0;
    if (t>1100) lm[13].y=.10;
    if (t>2100) lm[13].visibility=0;
  });
  assert.deepEqual(review.areas.map(a=>a.id),["shoulder_L"]);
  assert.ok(review.areas[0].projected);
  assert.equal(ranges.shoulder_elev_L,undefined);
  assert.match(areaSummary(review),/Torso angle unavailable/);
  assert.deepEqual(review.limited,["Left knee","Right knee"]);
  assert.deepEqual(visibleAreas(review.areas,clip.frames.at(-1),"upper"),[]);
});

test("both knees can match independently and disappear in the upper-body view", () => {
  const {review,clip} = reviewMotion((lm,t) => {
    if (t>1000) for (const ankle of [27,28]) {lm[ankle].y=.7; lm[ankle].z=.2;}
  });
  assert.deepEqual(review.areas.map(a=>a.id),["knee_L","knee_R"]);
  assert.equal(visibleAreas(review.areas,clip.frames.at(-1),"full").length,2);
  assert.deepEqual(visibleAreas(review.areas,clip.frames.at(-1),"upper"),[]);
  assert.deepEqual(visibleAreas(review.areas,null,"full"),[]);
});

test("no red for stationary poses, camera translation, spikes, occlusions or late samples", () => {
  for (const change of [
    lm=>{lm[13].y=.10;},
    (lm,t)=>{for (const p of lm) p.x+=.1*Math.sin(t/200);},
    (lm,t)=>{if (t===1200 || t===1250) lm[13].y=.10;},
    (lm,t)=>{if (t===1200) lm[13].visibility=0; else if (t>1200) lm[13].y=.1;},
    (lm,t)=>{lm[13].visibility=.55; if (t>1200) lm[13].y=.1;},
    (lm,t)=>{if (t>=4000) lm[13].y=.1;},
  ]) assert.deepEqual(reviewMotion(change,5000).review.areas,[]);
  const short = reviewMotion((lm,t)=>{if(t>400)lm[13].y=.10;},850);
  assert.deepEqual(short.review.areas,[]);
  assert.match(areaSummary(short.review),/Too little continuous tracking/);
});

test("skeleton directions follow the same mirrored elbow bend as the camera points", () => {
  const f = {image:{13:[.6,-.5],15:[.55,-.2]},points:{13:[0,0,0],15:[0,0,.1]}};
  const [x,y,z] = viewDirection(f,13,15);
  close(x,-.05); close(y,.3); close(z,.1);
  assert.equal(viewDirection(f,14,16),null);
  assert.equal(viewDirection(f,13,13),null);
});

test("replay uses the closest current sample and leaves tracking gaps empty", () => {
  const frames = [0,65,550,2800].map(t => ({t}));
  assert.equal(frameAt(frames,40),frames[1]);
  assert.equal(frameAt(frames,300),null);
  assert.equal(frameAt(frames,2800),frames[3]);
  assert.equal(frameAt([],0),null);
});

test("skeleton smoothing damps jitter, preserves a fast sweep and is independent of seek order", () => {
  const frames = Array.from({length:21},(_,i) => ({t:i*50, angle:i*8+(i%2 ? 4 : -4)}));
  const sample = t => poseBlends(frames,frames.indexOf(frameAt(frames,t)),t)
    .reduce((angle,[i,w]) => angle + w*(frames[i].angle-angle),0);
  // 160 degrees per second with 4 degrees of alternating noise, between samples too.
  for (const t of [800,200,555,490,510,555]) close(sample(t),t*.16,.5);
  assert.ok(sample(510) > sample(490)); // same nearest observation, distinct render times
  assert.equal(frames[10].angle,76); // original measurements stay intact
});

test("smoothing never blends over a dropout or wraps at the loop boundary", () => {
  const frames = [0,65,225,2000].map(t => ({t}));
  assert.deepEqual(poseBlends(frames,2,165),[[2,1]]);
  assert.deepEqual(poseBlends(frames,3,2000),[[3,1]]);
  assert.deepEqual(poseBlends([{t:0}],0,0),[[0,1]]);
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

