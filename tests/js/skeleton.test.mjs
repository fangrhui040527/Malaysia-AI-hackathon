import test from "node:test";
import assert from "node:assert/strict";
import { BONE_IDS } from "../../spine_service/static/body/contract.js";
import { correctedPose, lerpPose, poseFromMetrics, proceduralRig, rotationDegrees } from "../../spine_service/static/body/skeleton-pose.js";

test("angles retain the measured side, anatomical axis and sign", () => {
  const p = poseFromMetrics({ knee_flex_R: 65, knee_valgus_R: 14, trunk_ext: 24, neck_fwd: 21,
    shoulder_elev_L: 91, pelvis_drop: 6, hip_flex_R: 41, cadence: 150, ankle_roll_R: NaN });
  assert.deepEqual(p.knee_R, [65, 14, 0]);
  assert.deepEqual(p.hip_R, [41, 0, 0]);
  assert.deepEqual(p.shoulder_L, [0, 91, 0]);
  assert.deepEqual(p.pelvis, [0, 0, 6]);
  for (const id of ["L1","L2","L3","L4","L5","T10","T11","T12"]) assert.equal(p[id][0], -3);
  for (let i=1; i<=7; i++) assert.equal(p["C"+i][0], 3);
  assert.equal(p.cadence, undefined);
  assert.equal(p.ankle_R, undefined);
});

test("only a flagged component is corrected to its screening boundary", () => {
  const p = { knee_R: [50, 14, 0], knee_L: [8, 3, 0], pelvis: [0, 0, -12] };
  const out = correctedPose(p, [
    { metric: "knee_valgus_R", value: 14, threshold: 8 },
    { metric: "knee_flex_L", value: 8, threshold: 20 },
    { metric: "pelvis_drop", value: -12, threshold: 5 },
  ]);
  assert.deepEqual(out, { knee_R: [50,8,0], knee_L: [20,3,0], pelvis: [0,0,-5] });
  assert.deepEqual(p.knee_R, [50,14,0]);
});


test("rule-table absolute and side-gap flags preserve direction and ignore fatigue percentages", () => {
  const p = poseFromMetrics({pelvis_drop:-12,shoulder_elev_L:125,shoulder_elev_R:155,knee_valgus_R:14});
  const fixed = correctedPose(p, [
    {metric:"abs:pelvis_drop",value:12,threshold:5},
    {metric:"diff:shoulder_elev",side:"L",value:30,threshold:10},
    {rule:"fatigue.lunge",metric:"knee_valgus_R",value:60,threshold:30,unit:"% change over the set"},
  ]);
  assert.deepEqual(fixed.pelvis,[0,0,-5]);
  assert.deepEqual(fixed.shoulder_L,[0,145,0]);
  assert.deepEqual(fixed.shoulder_R,p.shoulder_R);
  assert.deepEqual(fixed.knee_R,p.knee_R);
});

test("pose interpolation preserves endpoints and interpolates absent joints from neutral", () => {
  const a = { knee_L: [30,0,0] }, b = { elbow_R: [80,0,0] };
  assert.deepEqual(lerpPose(a,b,0), a);
  assert.deepEqual(lerpPose(a,b,1), b);
  assert.deepEqual(lerpPose(a,b,0.5), { knee_L: [15,0,0], elbow_R: [40,0,0] });
});

test("every contract bone has geometry on a reachable joint, with anatomical laterality", () => {
  const { joints, parts } = proceduralRig();
  assert.deepEqual(parts.map(p => p.id).sort(), [...BONE_IDS].sort());
  const seen = new Set([null]);
  for (const j of joints) {
    assert.ok(seen.has(j.parent), j.id);
    seen.add(j.id);
    if (j.id.endsWith("_L")) assert.ok(j.at[0] > 0, j.id);
    if (j.id.endsWith("_R")) assert.ok(j.at[0] < 0, j.id);
  }
  for (const part of parts) {
    assert.ok(seen.has(part.joint), part.id);
    assert.ok(part.shapes.length > 0, part.id);
  }
});

test("visual knee bend goes back, hip flexion goes forward, valgus is mirrored and capped", () => {
  assert.deepEqual(rotationDegrees("knee_R",[65,14,0],1), [65,0,-14]);
  assert.deepEqual(rotationDegrees("knee_L",[65,14,0],1), [65,0,14]);
  assert.equal(rotationDegrees("hip_L",[40,0,0],1)[0], -40);
  assert.ok(rotationDegrees("knee_L",[90,30,0],3)[0] < 160);
});
