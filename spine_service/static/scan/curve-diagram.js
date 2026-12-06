// Back-view diagram of the measured spine line, drawn like a Cobb measurement: apex dot and end-plate lines
// on the most-tilted segments of each curve. Pure (returns SVG text): unit-tested with
// `node --test tests/js/conditions.test.mjs`. Seen from behind, so the person's right is the viewer's right.

export const EXAGGERATE = 2; // sideways offsets drawn twice as large so small curves are visible
const CX = 120, TOP = 52, PX = 2.6; // 100% of trunk length = 260 px
const PLATE = 34; // half-length of an end-plate line

const pt = ([x, y]) => [CX + x * PX * EXAGGERATE, TOP + y * PX];
const f = (n) => n.toFixed(1);

/** SVG markup for summary.back_profile and its scoliosis curves, or null without a back-view profile. */
export function curveDiagram(summary) {
  const profile = summary?.back_profile;
  if (!profile || profile.length < 2) return null;
  const p = profile.map(pt);
  const curves = summary.conditions?.find((c) => c.id === "scoliosis")?.curves ?? [];
  const marks = [];
  for (const c of curves) {
    for (const j of c.end_segments) {
      const [ax, ay] = p[j], [bx, by] = p[j + 1];
      const len = Math.hypot(bx - ax, by - ay) || 1;
      const nx = -(by - ay) / len, ny = (bx - ax) / len; // perpendicular to the segment
      const mx = (ax + bx) / 2, my = (ay + by) / 2;
      marks.push(`<line class="endplate" x1="${f(mx - nx * PLATE)}" y1="${f(my - ny * PLATE)}" x2="${f(mx + nx * PLATE)}" y2="${f(my + ny * PLATE)}"/>`);
    }
    const [x, y] = p[c.apex_index], right = c.direction === "right";
    marks.push(`<circle class="apex" cx="${f(x)}" cy="${f(y)}" r="6"/>`);
    marks.push(`<text class="angle" x="${f(x + (right ? 14 : -14))}" y="${f(y + 5)}" text-anchor="${right ? "start" : "end"}">about ${Math.round(c.angle_deg)}°</text>`);
  }
  const torso = "M60,40 C78,32 162,32 180,40 L172,150 C168,190 160,215 162,240 C166,270 176,300 180,320 L60,320 C64,300 74,270 78,240 C80,215 72,190 68,150 Z";
  return `<svg viewBox="0 0 240 360" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Spine line seen from behind">
<path class="torso" d="${torso}"/>
<line class="plumb" x1="${CX}" y1="${TOP - 18}" x2="${CX}" y2="${TOP + 278}"/>
<polyline class="spine" points="${p.map(([x, y]) => `${f(x)},${f(y)}`).join(" ")}"/>
${p.map(([x, y]) => `<circle class="joint" cx="${f(x)}" cy="${f(y)}" r="3.5"/>`).join("")}
${marks.join("\n")}
<text class="side" x="14" y="350">Left</text><text class="side" x="226" y="350" text-anchor="end">Right</text>
</svg>`;
}
