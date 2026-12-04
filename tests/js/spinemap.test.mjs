// Run: node --test tests/js/spinemap.test.mjs
import assert from "node:assert/strict";
import test from "node:test";

import { REGION_BANDS, regionForPart } from "../../spine_service/static/scan/spinemap.js";

test("depth from the top of the model maps to spinal regions in anatomical order", () => {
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
