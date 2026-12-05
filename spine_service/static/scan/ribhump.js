// Forward-bend rib-hump estimate from MediaPipe's body mask. Pure: unit-tested with
// `node --test tests/js/ribhump.test.mjs`.
// With the camera behind the person at about hip height, the top edge of the bent back is the profile a
// clinician sights along in the Adams test; a rib hump lifts one side. The tilt of that edge across the back
// approximates the scoliometer's angle of trunk rotation. Raw (unmirrored) image, so image right = the
// person's right. A camera estimate, not a scoliometer reading.

export const MASK_ON = 0.5;
const INNER = 0.15;     // skip the middle of the back (spine groove) ...
const OUTER = 0.95;     // ... and the very edges, as fractions of the half-width
const MIN_SIDE = 0.6;   // share of columns on each side that must show a clear back edge
const MAX_DEG = 45;

// Top-most body row in column x, or null when there is no body or it touches the frame top (cut off).
function topEdge(mask, width, height, x) {
  if (x < 0 || x >= width) return null;
  for (let y = 0; y < height; y++) if (mask[y * width + x] >= MASK_ON) return y === 0 ? null : y;
  return null;
}

/** Degrees; + = the person's right side higher. null when the back edge cannot be read. */
export function trunkRotationDeg(mask, width, height, lm) {
  if (!mask || !lm) return null;
  const ids = [11, 12, 23, 24];
  if (ids.some((i) => !Number.isFinite(lm[i]?.x))) return null;
  const cx = (ids.reduce((s, i) => s + lm[i].x, 0) / ids.length) * width;
  const half = (Math.max(Math.abs(lm[11].x - lm[12].x), Math.abs(lm[23].x - lm[24].x)) / 2) * width;
  if (half < 4) return null;
  const pts = [];
  let left = 0, right = 0, perSide = 0;
  for (let d = Math.ceil(half * INNER); d <= half * OUTER; d++) {
    perSide += 1;
    for (const sign of [-1, 1]) {
      const x = Math.round(cx + sign * d), y = topEdge(mask, width, height, x);
      if (y == null) continue;
      pts.push([x - cx, y]);
      if (sign < 0) left += 1; else right += 1;
    }
  }
  if (!perSide || left < perSide * MIN_SIDE || right < perSide * MIN_SIDE) return null;
  // Least-squares slope of the edge: an even (symmetric) back shape adds nothing, one raised side tilts it.
  const n = pts.length, mx = pts.reduce((s, p) => s + p[0], 0) / n, my = pts.reduce((s, p) => s + p[1], 0) / n;
  let sxy = 0, sxx = 0;
  for (const [x, y] of pts) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; }
  const deg = (Math.atan(-sxy / sxx) * 180) / Math.PI; // image y grows downward: a higher right edge is negative slope
  return Math.abs(deg) <= MAX_DEG ? Math.round(deg * 10) / 10 : null;
}
