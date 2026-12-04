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
