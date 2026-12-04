// Where the spine sits inside the Hi3D model, as depth from its top (0) to its bottom (1).
// Measured on the Hi3D split (55 parts): neck pieces end ~0.15, the wider lumbar bodies start ~0.57,
// the hip bones start ~0.76. Parts are not one per vertebra, so levels are height bands.
const COLUMN = [
  { region: "neck", from: 0, to: 0.15, ids: [1, 2, 3, 4, 5, 6, 7].map((i) => `C${i}`) },
  { region: "upper_back", from: 0.15, to: 0.565, ids: Array.from({ length: 12 }, (_, i) => `T${i + 1}`) },
  { region: "lower_back", from: 0.565, to: 0.76, ids: [1, 2, 3, 4, 5].map((i) => `L${i}`) },
];

export const REGION_BANDS = [...COLUMN.map(({ region, from, to }) => ({ id: region, from, to })), { id: "pelvis", from: 0.76, to: 1 }];

// The service's bone names (spine_service/bones.py), top to bottom, each with its height band.
export const SPINE_LEVELS = COLUMN.flatMap(({ region, from, to, ids }) => ids.map((id, i) => ({
  id, region, from: from + ((to - from) * i) / ids.length, to: from + ((to - from) * (i + 1)) / ids.length,
})));

const clamp01 = (d) => Math.min(Math.max(d, 0), 1);

export function regionForPart(depth) {
  const d = clamp01(depth);
  return (REGION_BANDS.find((b) => d >= b.from && d < b.to) ?? REGION_BANDS[REGION_BANDS.length - 1]).id;
}

export function levelForDepth(depth) {
  const d = clamp01(depth);
  return SPINE_LEVELS.find((lv) => d >= lv.from && d < lv.to)?.id ?? "pelvis";
}

// SpinalStatus bone degrees [x, y, z] -> three.js Euler radians for a model whose front faces +Z.
// x: positive = forward -> +X rotation. z: positive = top leans to the viewer's right -> -Z rotation.
export function threeRotation([x = 0, y = 0, z = 0] = []) {
  const r = Math.PI / 180;
  return [x * r, y * r, -z * r];
}

export const NECK_IDS = COLUMN[0].ids;

// Angles (degrees) to pose the model with. The scan's neck reading (ear over the neck base, from vertical)
// is where the head sits; the model has no skull, so the difference from the neck's current lean is
// spread evenly over C1-C7 and the neck bends forward as a curve.
export function poseAngles(summary, currentNeckLeanDeg = 0) {
  const out = {};
  for (const [id, v] of Object.entries(summary?.bones ?? {})) if (id !== "skull") out[id] = [...v];
  const neck = summary?.regions?.find((r) => r.id === "neck")?.angles?.forward_deg;
  if (neck != null) {
    const share = (neck - currentNeckLeanDeg) / NECK_IDS.length;
    for (const id of NECK_IDS) {
      const [x = 0, y = 0, z = 0] = out[id] ?? [];
      out[id] = [x + share, y, z];
    }
  }
  return out;
}

export function scaleAngles(angles, k) {
  return Object.fromEntries(Object.entries(angles).map(([id, v]) => [id, v.map((d) => d * k)]));
}

// x: positive = forward. z: positive = top leans to the viewer's right facing the person = their left.
export function describeAngle([x = 0, , z = 0] = []) {
  const parts = [];
  if (Math.abs(x) >= 0.5) parts.push(`${Math.abs(x).toFixed(1)}° ${x > 0 ? "forward" : "back"}`);
  if (Math.abs(z) >= 0.5) parts.push(`${Math.abs(z).toFixed(1)}° to their ${z > 0 ? "left" : "right"}`);
  return parts.join(" · ");
}

// 0 = level, 1 = slight, 2 = clear, 3 = large; by the combined tilt of one piece.
export function heatLevel([x = 0, , z = 0] = []) {
  const m = Math.hypot(x, z);
  return m < 1 ? 0 : m < 3 ? 1 : m < 6 ? 2 : 3;
}

// Label centre lines: keep order, at least `gap` apart, inside [lo + gap/2, hi - gap/2].
export function layoutLabels(ys, gap, lo, hi) {
  const out = [...ys];
  for (let i = 0; i < out.length; i++) out[i] = Math.max(out[i], i ? out[i - 1] + gap : lo + gap / 2);
  for (let i = out.length - 1; i >= 0; i--) out[i] = Math.min(out[i], i < out.length - 1 ? out[i + 1] - gap : hi - gap / 2);
  return out;
}
