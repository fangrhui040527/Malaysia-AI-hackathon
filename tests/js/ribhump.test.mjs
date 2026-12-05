// Run: node --test tests/js/ribhump.test.mjs
import assert from "node:assert/strict";
import test from "node:test";

import { trunkRotationDeg } from "../../spine_service/static/scan/ribhump.js";

const W = 320, H = 240;

// MediaPipe-style landmarks for someone bent forward, back to the camera (normalized, unmirrored).
function bentLandmarks(cx = 0.5) {
  const lm = Array.from({ length: 33 }, () => ({ x: cx, y: 0.5, visibility: 1 }));
  lm[11] = { x: cx - 0.12, y: 0.62, visibility: 1 }; lm[12] = { x: cx + 0.12, y: 0.62, visibility: 1 };
  lm[23] = { x: cx - 0.09, y: 0.42, visibility: 1 }; lm[24] = { x: cx + 0.09, y: 0.42, visibility: 1 };
  return lm;
}

// Body mask whose top edge across the back is a straight line tilted by `deg` (+ = image right higher).
function backMask(deg, cx = 0.5, top = 0.35) {
  const m = new Float32Array(W * H), slope = Math.tan((deg * Math.PI) / 180);
  for (let x = 0; x < W; x++) {
    const inside = Math.abs(x - cx * W) < 0.16 * W;
    const edge = top * H - slope * (x - cx * W);
    for (let y = 0; y < H; y++) if (inside && y >= edge) m[y * W + x] = 0.95;
  }
  return m;
}

test("a level back reads about zero", () => {
  assert.ok(Math.abs(trunkRotationDeg(backMask(0), W, H, bentLandmarks())) < 0.5);
});

test("the higher side gives the sign: + is the person's right (image right, camera behind)", () => {
  const right = trunkRotationDeg(backMask(8), W, H, bentLandmarks());
  const left = trunkRotationDeg(backMask(-8), W, H, bentLandmarks());
  assert.ok(Math.abs(right - 8) < 1, `right ${right}`);
  assert.ok(Math.abs(left + 8) < 1, `left ${left}`);
});

test("works off-centre too", () => {
  const v = trunkRotationDeg(backMask(5, 0.4), W, H, bentLandmarks(0.4));
  assert.ok(Math.abs(v - 5) < 1, `${v}`);
});

test("no body, no landmarks or a back cut off by the frame top gives null", () => {
  assert.equal(trunkRotationDeg(new Float32Array(W * H), W, H, bentLandmarks()), null);
  assert.equal(trunkRotationDeg(backMask(0), W, H, null), null);
  assert.equal(trunkRotationDeg(backMask(0, 0.5, 0), W, H, bentLandmarks()), null);
});
