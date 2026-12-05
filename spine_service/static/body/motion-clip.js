// MediaPipe's 3D skeleton is hip-centred. Fit one scale and translation to
// the image so steps and jumps survive while preserving the measured angles.
const landmarks = [0,7,8,11,12,13,14,15,16,19,20,23,24,25,26,27,28,29,30,31,32];
const duration = 3000;

function skeletonPoints({ lm, world, aspect = 1 }) {
  const ids = landmarks.filter(i => {
    const p = lm?.[i], q = world?.[i];
    return p && q && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1
      && (p.visibility ?? 1) >= 0.5 && (q.visibility ?? 1) >= 0.5
      && [q.x, q.y, q.z].every(Number.isFinite);
  });
  const mean = (points, axis) => ids.reduce((sum, i) => sum + points[i][axis], 0) / ids.length;
  const x = mean(lm, "x"), y = mean(lm, "y");
  const wx = mean(world, "x"), wy = mean(world, "y");
  let projected = 0, observed = 0;
  for (const i of ids) {
    projected += (world[i].x - wx) ** 2 + (world[i].y - wy) ** 2;
    observed += ((lm[i].x - x) * aspect) ** 2 + (lm[i].y - y) ** 2;
  }
  const scale = projected > 1e-6 && observed > 1e-6 ? Math.sqrt(observed / projected) : 1;
  const points = {}, image = {};
  for (const i of ids) {
    const p = world[i];
    points[i] = [x * aspect + scale * (p.x - wx), -y - scale * (p.y - wy), -scale * p.z];
    image[i] = [lm[i].x * aspect, -lm[i].y];
  }
  return {points,image};
}

// Only two short windows of joint positions are retained, never camera pixels.
export function createMotionClip() {
  let recent = [], best = [], bestScore = 0, previous = {}, start;
  function push(frame, angles) {
    start ??= frame.t;
    const t = frame.t - start;
    const dt = t - (recent.at(-1)?.t ?? -Infinity);
    const {points,image} = skeletonPoints(frame);
    const count = Object.keys(points).length;
    if (!count || dt > 400) {
      recent = [];
      previous = {};
    }
    if (!count || dt < 50) return;
    // Prefer visible body parts and sustained change. Cap isolated jumps.
    let change = 0;
    for (const [key, angle] of Object.entries(angles)) {
      change += Math.min(10, Math.abs(angle - (previous[key] ?? angle)));
    }
    previous = angles;
    // Whole-body travel can leave every joint angle unchanged.
    const last = recent.at(-1)?.points;
    for (const id of landmarks) {
      if (!points[id] || !last?.[id]) continue;
      const distance = Math.hypot(...points[id].map((v, i) => v - last[id][i]));
      change += Math.min(2, distance * 80);
    }
    const score = recent.length ? count + change * 30 / dt : count;
    recent.push({ t, points, image, score });
    while (recent.length > 1 && t - recent[1].t >= duration) recent.shift();
    let total = 0;
    for (let i = 1; i < recent.length; i++) {
      total += recent[i].score * (recent[i].t - Math.max(recent[i - 1].t, t - duration));
    }
    // Prefer a full-length replay when one is available.
    const full = t - recent[0].t >= duration;
    const bestFull = best.length > 0 && best.at(-1).t - best[0].t >= duration;
    if ((full && !bestFull) || (full === bestFull && total > bestScore)) {
      bestScore = total;
      best = recent.slice();
    }
  }
  function finish() {
    if (!best.length) return null;
    const end = best.at(-1).t;
    return { frames: best, start: Math.max(best[0].t, end - duration), end };
  }
  return { push, finish };
}
