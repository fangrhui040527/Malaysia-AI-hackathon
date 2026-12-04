// Run: node --test tests/js/spinemap.test.mjs
import assert from "node:assert/strict";
import test from "node:test";

import { REGION_BANDS, SPINE_LEVELS, levelForDepth, regionForPart, threeRotation } from "../../spine_service/static/scan/spinemap.js";

test("depth from the top of the model maps to spinal regions in anatomical order", () => {
  // Measured on the Hi3D split: neck parts end ~0.15, wide lumbar bodies start ~0.57, hip bones ~0.76.
  assert.equal(regionForPart(0.02), "neck");
  assert.equal(regionForPart(0.35), "upper_back");
  assert.equal(regionForPart(0.62), "lower_back");
  assert.equal(regionForPart(0.95), "pelvis");
});

test("bands cover 0..1 without gaps and use SpinalStatus region ids", () => {
  let prev = 0;
  for (const band of REGION_BANDS) {
    assert.equal(band.from, prev);
    assert.ok(band.to > band.from);
    prev = band.to;
  }
  assert.equal(prev, 1);
  assert.deepEqual(REGION_BANDS.map((b) => b.id), ["neck", "upper_back", "lower_back", "pelvis"]);
  assert.equal(regionForPart(-0.1), "neck");
  assert.equal(regionForPart(1.2), "pelvis");
});

test("levels follow the service's bone names top to bottom, then the pelvis", () => {
  assert.equal(SPINE_LEVELS.length, 24);
  assert.deepEqual([SPINE_LEVELS[0].id, SPINE_LEVELS[6].id, SPINE_LEVELS[7].id, SPINE_LEVELS[18].id, SPINE_LEVELS[19].id, SPINE_LEVELS[23].id],
    ["C1", "C7", "T1", "T12", "L1", "L5"]);
  assert.equal(levelForDepth(0.001), "C1");
  assert.equal(levelForDepth(0.149), "C7");
  assert.equal(levelForDepth(0.151), "T1");
  assert.equal(levelForDepth(0.564), "T12");
  assert.equal(levelForDepth(0.75), "L5");
  assert.equal(levelForDepth(0.8), "pelvis");
  // Each level's region agrees with the region bands.
  for (const lv of SPINE_LEVELS) assert.equal(regionForPart((lv.from + lv.to) / 2), lv.region, lv.id);
});

test("bone degrees convert to three.js radians for a model facing +Z", () => {
  // Contract: x positive = forward (side view); z positive = top leans to the viewer's right (front view).
  const [rx, ry, rz] = threeRotation([10, 0, 5]);
  assert.ok(Math.abs(rx - (10 * Math.PI) / 180) < 1e-12); // +X rotation tips +Y toward +Z (forward)
  assert.equal(ry, 0);
  assert.ok(Math.abs(rz + (5 * Math.PI) / 180) < 1e-12); // -Z rotation tips +Y toward +X (viewer's right)
});

import { describeAngle, heatLevel, layoutLabels, poseAngles, scaleAngles } from "../../spine_service/static/scan/spinemap.js";

test("measured neck lean beyond the model's own lean bends the neck forward, spread over C1-C7", () => {
  const summary = { regions: [{ id: "neck", angles: { forward_deg: 24 } }], bones: { C3: [1, 0, 0.5], L5: [6, 0, -1], skull: [15, 0, 0] } };
  const a = poseAngles(summary, 10); // model already leans 10 deg -> 14 deg more, 2 per level
  for (const id of ["C1", "C2", "C4", "C5", "C6", "C7"]) assert.deepEqual(a[id], [2, 0, 0], id);
  assert.deepEqual(a.C3, [3, 0, 0.5]);
  assert.deepEqual(a.L5, [6, 0, -1]);
  assert.equal(a.skull, undefined); // no skull in the model; the neck carries the head position
  assert.deepEqual(poseAngles({ bones: { L5: [1, 0, 0] } }, 10), { L5: [1, 0, 0] }); // no neck reading: untouched
  assert.deepEqual(poseAngles(null), {});
});

test("exaggeration multiplies every angle", () => {
  assert.deepEqual(scaleAngles({ L5: [2, 0, -1], pelvis: [1, 0, 3] }, 3), { L5: [6, 0, -3], pelvis: [3, 0, 9] });
});

test("angle labels use plain directions and skip tiny angles", () => {
  assert.equal(describeAngle([6.28, 0, -1.03]), "6.3° forward · 1.0° to their right");
  assert.equal(describeAngle([-2.54, 0, 0.2]), "2.5° back");
  assert.equal(describeAngle([0.2, 0, 0.89]), "0.9° to their left");
  assert.equal(describeAngle([0.1, 0, -0.3]), "");
  assert.equal(describeAngle(undefined), "");
});

test("heat level grows with the size of the angle", () => {
  assert.equal(heatLevel([0.5, 0, 0.5]), 0);
  assert.equal(heatLevel([2, 0, 0]), 1);
  assert.equal(heatLevel([-4, 0, 1]), 2);
  assert.equal(heatLevel([6.28, 0, -1.03]), 3);
});

test("labels keep their order and a minimum gap, inside the view", () => {
  assert.deepEqual(layoutLabels([50, 52, 120], 16, 0, 200), [50, 66, 120]);
  assert.deepEqual(layoutLabels([190, 195], 16, 0, 200), [176, 192]); // pushed back up from the bottom edge
  assert.deepEqual(layoutLabels([], 16, 0, 200), []);
});
