// Run: node --test tests/js/protocol.test.mjs
import assert from "node:assert/strict";
import test from "node:test";

import {
  LM, STEPS, Steadiness, analyzePose, cropBox, evaluateStep, statusCopy,
} from "../../spine_service/static/scan/protocol.js";

// Build 33 landmarks; unspecified points sit on the hip midpoint, fully visible.
function pose(points, visibility = 1) {
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.55, visibility }));
  for (const [i, [x, y, v]] of Object.entries(points)) lm[i] = { x, y, visibility: v ?? visibility };
  return lm;
}

// Coordinates are for aspect 1 to keep the arithmetic readable.
const FRONT = {
  [LM.NOSE]: [0.5, 0.12], [LM.L_EAR]: [0.53, 0.11], [LM.R_EAR]: [0.47, 0.11],
  [LM.L_SH]: [0.58, 0.25], [LM.R_SH]: [0.42, 0.25],
  [LM.L_WR]: [0.6, 0.5], [LM.R_WR]: [0.4, 0.5],
  [LM.L_HIP]: [0.55, 0.5], [LM.R_HIP]: [0.45, 0.5],
  [LM.L_ANK]: [0.55, 0.85], [LM.R_ANK]: [0.45, 0.85],
};
const mirrorX = (pts) => Object.fromEntries(Object.entries(pts).map(([i, [x, y, v]]) => [i, [1 - x, y, v]]));
const BACK = mirrorX(FRONT);
// Side-on, looking straight ahead: the ears overlap and the nose points away from them.
const SIDE = {
  ...FRONT, [LM.L_SH]: [0.51, 0.25], [LM.R_SH]: [0.49, 0.25], [LM.L_HIP]: [0.51, 0.5], [LM.R_HIP]: [0.49, 0.5],
  [LM.NOSE]: [0.55, 0.12], [LM.L_EAR]: [0.505, 0.11], [LM.R_EAR]: [0.495, 0.11],
};
const ARMS = { ...FRONT, [LM.L_WR]: [0.9, 0.26], [LM.R_WR]: [0.1, 0.26] };
// Back to the camera, upper body shifted sideways: torso 0.25 long, shoulders 0.08 over -> about 18 degrees.
// Seen from behind, the person's left is the image left.
const shiftTop = (pts, dx) => Object.fromEntries(Object.entries(pts).map(([i, [x, y, v]]) =>
  [i, Number(i) <= LM.R_WR ? [x + dx, y, v] : [x, y, v]]));
const LEAN_LEFT = shiftTop(BACK, -0.08);
const LEAN_RIGHT = shiftTop(BACK, 0.08);

const step = (id) => STEPS.find((s) => s.id === id);

test("step ids match the service contract (side bends replaced the forward bend)", () => {
  assert.deepEqual(STEPS.map((s) => s.id),
    ["front_stance", "side_stance", "back_stance", "side_bend_left", "side_bend_right", "shoulder_abduction", "walking"]);
  assert.equal(step("side_bend_left").repeats, 2);
  assert.equal(step("side_bend_right").repeats, 2);
});

test("side bends: lean direction seen from behind", () => {
  const left = analyzePose(pose(LEAN_LEFT), 1), right = analyzePose(pose(LEAN_RIGHT), 1);
  assert.ok(left.back && left.leanDeg < -10 && left.leanLeft && !left.leanRight);
  assert.ok(right.back && right.leanDeg > 10 && right.leanRight && !right.leanLeft);
  assert.equal(evaluateStep(step("side_bend_left"), left, true).ok, true);
  assert.equal(evaluateStep(step("side_bend_right"), right, true).ok, true);
});

test("side bends: standing straight or leaning the wrong way gets a hint", () => {
  const upright = evaluateStep(step("side_bend_left"), analyzePose(pose(BACK), 1), true);
  assert.equal(upright.failing, "leanLeft");
  assert.equal(upright.message, "Slide your left hand down the side of your leg");
  const wrong = evaluateStep(step("side_bend_left"), analyzePose(pose(LEAN_RIGHT), 1), true);
  assert.equal(wrong.message, "Lean to your left, not your right");
  const wrongR = evaluateStep(step("side_bend_right"), analyzePose(pose(LEAN_LEFT), 1), true);
  assert.equal(wrongR.message, "Lean to your right, not your left");
});

test("side bends need the back to the camera", () => {
  const facing = analyzePose(pose(shiftTop(FRONT, -0.08)), 1);
  assert.equal(evaluateStep(step("side_bend_left"), facing, true).failing, "back");
});

test("front pose passes front step and fails side/back", () => {
  const a = analyzePose(pose(FRONT), 1);
  assert.ok(a.body && a.front && !a.back && !a.side);
  assert.equal(a.distance, "ok");
  assert.equal(evaluateStep(step("front_stance"), a, true).ok, true);
  assert.equal(evaluateStep(step("side_stance"), a, true).failing, "side");
  assert.equal(evaluateStep(step("back_stance"), a, true).failing, "back");
});

test("back and side poses are recognised", () => {
  assert.ok(analyzePose(pose(BACK), 1).back);
  assert.ok(analyzePose(pose(SIDE), 1).side);
  assert.equal(evaluateStep(step("side_stance"), analyzePose(pose(SIDE), 1), true).ok, true);
});

test("arms out", () => {
  assert.ok(analyzePose(pose(ARMS), 1).arms);
  assert.ok(!analyzePose(pose(FRONT), 1).arms);
  assert.equal(evaluateStep(step("shoulder_abduction"), analyzePose(pose(ARMS), 1), true).ok, true);
});

test("side view passes with the far knee hidden", () => {
  const farKneeHidden = { ...SIDE, [LM.R_KNEE]: [0.5, 0.68, 0.2] };
  const a = analyzePose(pose(farKneeHidden), 1);
  assert.ok(a.body);
  assert.equal(evaluateStep(step("side_stance"), a, true).ok, true);
});

test("side view with the head turned to the camera fails the head check", () => {
  // Real clips: ears 0.14-0.20 of torso length apart when looking at the screen (neck read 23-34 deg),
  // 0.01-0.10 when looking straight ahead (neck read 6-14 deg).
  const lookingAtCamera = { ...SIDE, [LM.NOSE]: [0.52, 0.12], [LM.L_EAR]: [0.54, 0.11], [LM.R_EAR]: [0.5, 0.11] };
  const turned = analyzePose(pose(lookingAtCamera), 1);
  assert.ok(turned.side && !turned.headAhead);
  const ev = evaluateStep(step("side_stance"), turned, true);
  assert.equal(ev.failing, "head");
  assert.equal(ev.message, "Look straight ahead, not at the screen");
  assert.ok(analyzePose(pose(SIDE), 1).headAhead);
  // Only the side step cares where the head points.
  assert.ok(!step("front_stance").checks.includes("head"));
});

test("hints: not present, cut-off feet, too far, not still", () => {
  assert.equal(evaluateStep(step("front_stance"), analyzePose(null), true).message, "Step into the picture");
  const cut = analyzePose(pose({ ...FRONT, [LM.L_KNEE]: [0.55, 1.05], [LM.R_KNEE]: [0.45, 1.05] }), 1);
  assert.equal(evaluateStep(step("front_stance"), cut, true).failing, "body");
  const feetOut = analyzePose(pose({ ...FRONT, [LM.L_ANK]: [0.55, 1.05, 0.1], [LM.R_ANK]: [0.45, 1.05, 0.1] }), 1);
  assert.equal(evaluateStep(step("front_stance"), feetOut, true).ok, true);
  const close = analyzePose(pose({ ...FRONT, [LM.L_HIP]: [0.55, 0.8], [LM.R_HIP]: [0.45, 0.8] }), 1);
  assert.equal(close.distance, "near");
  const small = Object.fromEntries(Object.entries(FRONT).map(([i, [x, y]]) => [i, [x, 0.4 + y * 0.4]]));
  const far = analyzePose(pose(small), 1);
  assert.equal(far.distance, "far");
  assert.equal(evaluateStep(step("front_stance"), far, true).message, "Come a little closer");
  assert.equal(evaluateStep(step("front_stance"), analyzePose(pose(FRONT), 1), false).failing, "still");
});

test("steadiness needs a full still window and resets on loss", () => {
  const s = new Steadiness(600, 0.02);
  const a = analyzePose(pose(FRONT), 1);
  for (let t = 0; t <= 600; t += 50) s.push(t, a);
  assert.equal(s.isStill(600), true);
  const moved = analyzePose(pose({ ...FRONT, [LM.L_SH]: [0.68, 0.25], [LM.R_SH]: [0.52, 0.25] }), 1);
  s.push(650, moved);
  assert.equal(s.isStill(650), false);
  s.push(700, { present: false });
  assert.equal(s.isStill(700), false);
});

test("crop box is 3:4, padded and inside the frame", () => {
  const box = cropBox(pose(FRONT), 1280, 720);
  assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.w <= 1280 && box.y + box.h <= 720);
  assert.ok(Math.abs(box.w / box.h - 0.75) < 0.02);
  assert.equal(cropBox(pose(FRONT, 0.1), 1280, 720), null);
});

test("status copy avoids diagnosis wording", () => {
  for (const s of ["normal", "watch", "check", "unknown"]) {
    assert.ok(!/diagnos|scoliosis|kyphosis|disease/i.test(JSON.stringify(statusCopy(s))));
  }
});
