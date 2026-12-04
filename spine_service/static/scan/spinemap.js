// Where each SpinalStatus region sits along the Hi3D spine model, as depth from its top (0) to its
// bottom (1). The model runs from C1 to the bottom of the pelvis; the column (C1-L5) fills about the top
// 74%, split by typical adult proportions: cervical ~22%, thoracic ~47%, lumbar ~31% of the column.
export const REGION_BANDS = [
  { id: "neck", from: 0, to: 0.16 },
  { id: "upper_back", from: 0.16, to: 0.51 },
  { id: "lower_back", from: 0.51, to: 0.74 },
  { id: "pelvis", from: 0.74, to: 1 },
];

export function regionForPart(depth) {
  const d = Math.min(Math.max(depth, 0), 1);
  return (REGION_BANDS.find((b) => d >= b.from && d < b.to) ?? REGION_BANDS[REGION_BANDS.length - 1]).id;
}
