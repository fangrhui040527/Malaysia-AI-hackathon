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
