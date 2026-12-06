// Run: node --test tests/js/conditions.test.mjs
import assert from "node:assert/strict";
import test from "node:test";

import { conditionView } from "../../spine_service/static/scan/conditions.js";
import { curveDiagram } from "../../spine_service/static/scan/curve-diagram.js";

// Back-view profile from the service: 7 points neck -> hip, % of trunk length, x toward the person's right.
const C_RIGHT = [[0, 0], [3.5, 16.5], [5.6, 33.2], [6.1, 50], [5.6, 66.8], [3.5, 83.5], [0, 100]];
const scoliosis = (over = {}) => ({
  id: "scoliosis", level: "likely", angle_deg: 24, pattern: "c_curve", evidence: ["C-shaped curve …"],
  curves: [{ apex: "mid_back", direction: "right", angle_deg: 24, apex_index: 3, end_segments: [0, 5] }], ...over,
});

test("scoliosis card names the shape, angle and asks for an X-ray", () => {
  const v = conditionView(scoliosis());
  assert.equal(v.tone, "check");
  assert.equal(v.chip, "Check-up recommended");
  assert.equal(v.title, "Sideways curve of the spine (scoliosis)");
  assert.equal(v.angle, "About 24° (C-shaped curve)");
  assert.match(v.footer, /X-ray/);
  assert.deepEqual(v.evidence, ["C-shaped curve …"]);
});

test("levels map onto the existing card colours", () => {
  assert.equal(conditionView({ id: "kyphosis", level: "low", angle_deg: 20 }).tone, "normal");
  assert.equal(conditionView({ id: "kyphosis", level: "possible", angle_deg: 30 }).tone, "watch");
  const unknown = conditionView({ id: "flat_back", level: "unknown", angle_deg: null });
  assert.equal(unknown.tone, "unknown");
  assert.equal(unknown.angle, "");
});

test("uneven side bending card shows the difference and both sides", () => {
  const v = conditionView({ id: "uneven_side_bend", level: "likely", angle_deg: 12,
    evidence: ["Bends 28° to the left and 16° to the right."] });
  assert.equal(v.title, "Uneven side bending");
  assert.equal(v.angle, "About 12° difference");
  assert.equal(v.chip, "Check-up recommended");
  assert.equal(conditionView({ id: "uneven_side_bend", level: "possible", angle_deg: 7 }).chip, "Worth monitoring");
  assert.equal(conditionView({ id: "uneven_side_bend", level: "low", angle_deg: 2 }).chip, "Within typical range");
  assert.equal(v.tone, "check");
  assert.match(v.line, /physiotherapist/);
  assert.match(v.line, /tight muscles/);
  assert.deepEqual(v.evidence, ["Bends 28° to the left and 16° to the right."]);
  assert.equal(conditionView({ id: "uneven_side_bend", level: "unknown", angle_deg: null }).angle, "");
});

test("every condition id has a readable title", () => {
  for (const id of ["scoliosis", "uneven_side_bend", "kyphosis", "hyperlordosis", "flat_back", "forward_head", "pelvic_tilt"]) {
    assert.doesNotMatch(conditionView({ id, level: "low", angle_deg: 1 }).title, /_/);
  }
});

test("diagram needs a back-view profile", () => {
  assert.equal(curveDiagram({ back_profile: null, conditions: [] }), null);
});

test("diagram draws the spine, the apex and two end-plate lines per curve", () => {
  const svg = curveDiagram({ back_profile: C_RIGHT, conditions: [scoliosis()] });
  const pts = svg.match(/<polyline class="spine" points="([^"]+)"/)[1].trim().split(/\s+/);
  assert.equal(pts.length, 7);
  assert.equal((svg.match(/class="endplate"/g) ?? []).length, 2);
  assert.equal((svg.match(/class="apex"/g) ?? []).length, 1);
  assert.match(svg, /about 24°/);
  // Seen from behind, the person's right is the viewer's right: the apex sits right of the neck-hip line.
  const [ax] = pts[3].split(",").map(Number), [nx] = pts[0].split(",").map(Number);
  assert.ok(ax > nx);
});

test("a straight spine draws no curve marks", () => {
  const straight = C_RIGHT.map(([, y]) => [0, y]);
  const svg = curveDiagram({ back_profile: straight, conditions: [scoliosis({ level: "low", pattern: "straight", curves: [], angle_deg: 0 })] });
  assert.equal((svg.match(/class="endplate"/g) ?? []).length, 0);
});
