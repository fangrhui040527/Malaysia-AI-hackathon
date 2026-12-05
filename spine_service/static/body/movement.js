import { movementAngles } from "./angles.js";
import { createMotionClip } from "./motion-clip.js";

const joints = {
  shoulder_elev: "Arm lift",
  elbow_flex: "Elbow bend",
  hip_flex: "Hip bend",
  knee_flex: "Knee bend",
};

// Keep three readings per measurement to reject isolated spikes. Only adjacent
// visible samples contribute tracking time.
function measurements() {
  const readings = new Map();
  const ranges = {};
  function update(raw, dt) {
    const current = {};
    for (const [key, reading] of readings) {
      if (dt > 400 || !(key in raw)) reading.recent.length = 0;
    }
    for (const [key, value] of Object.entries(raw)) {
      if (!readings.has(key)) {
        readings.set(key, { recent: [], range: { min: Infinity, max: -Infinity, ms: 0 } });
      }
      const { recent, range } = readings.get(key);
      if (recent.length === 3) {
        recent.shift();
        range.ms += dt;
      }
      recent.push(value);
      if (recent.length < 3) continue;
      const median = Math.round([...recent].sort((a, b) => a - b)[1]);
      current[key] = median;
      range.min = Math.min(range.min, median);
      range.max = Math.max(range.max, median);
      if (range.ms >= 1000) ranges[key] = range;
    }
    return current;
  }
  return { update, ranges };
}

const parts = { 0:"nose", 7:"ear", 11:"shoulder", 13:"elbow", 15:"wrist", 19:"hand",
  23:"hip", 25:"knee", 27:"ankle", 29:"heel", 31:"foot" };

export function createMovementCheck(preview = false) {
  const angles = measurements(), positions = measurements(), projected = measurements();
  const clip = preview ? createMotionClip() : null;
  let lastTime = -Infinity;
  function push(frame) {
    const { t, lm, world, aspect = 1 } = frame;
    if (!Number.isFinite(t) || t <= lastTime) return {};
    const dt = t - lastTime;
    lastTime = t;
    const current = angles.update(movementAngles(lm, world), dt);
    // Track translation independently of joint bends, including partial views.
    const xy = {};
    const plane = lm?.map((p,i) => {
      if (!p || !(p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1 && (p.visibility ?? 1) >= .5)) return null;
      if (parts[i] || (i > 1 && parts[i-1])) {
        xy[i+"x"] = p.x * aspect * 100;
        xy[i+"y"] = p.y * 100;
      }
      return { x:p.x * aspect, y:p.y, z:0 };
    });
    positions.update(xy, dt);
    if (clip) {
      projected.update(movementAngles(lm, plane), dt);
      clip.push(frame, current);
    }
    return current;
  }
  function result(demo = false) {
    return { mode:"general", demo, ranges:angles.ranges, positions:positions.ranges,
      projected:projected.ranges, clip:clip?.finish() };
  }
  return { push, ranges:angles.ranges, positions:positions.ranges, result };
}

export function positionHighlight(ranges) {
  let key, span = 0;
  for (const [id, {min,max}] of Object.entries(ranges)) {
    if (max-min > span) { key = id; span = max-min; }
  }
  if (!key) return "";
  const i = parseInt(key,10);
  const name = !i ? parts[i] : i % 2 ? "left " + parts[i] : "right " + parts[i-1];
  const axis = key.endsWith("x") ? "side to side" : "up and down";
  return `Your ${name} covered the widest span on camera, ${span}% of the frame height ${axis}. Camera motion and tracking noise can affect this estimate.`;
}

// Feed one synthetic arm lift through the same analysis and replay as the camera.
export function demoMovement(preview = false) {
  const check = createMovementCheck(preview);
  for (let t = 0; t <= 3100; t += 50) {
    const lift = (1 - Math.cos((t - 100) * Math.PI / 1500)) / 2;
    const world = Array(33);
    for (const side of [0, 1]) {
      const s = side ? -1 : 1;
      const put = (i, x, y, z) => world[i + side] = { x: s * x, y, z };
      put(7, .073, -.71, 0);
      put(23, .103, 0, 0);
      put(25, .105, .46, -.018);
      put(27, .112, .83, 0);
      put(31, .15, .89, -.16);
      let x = .17, y = -.512;
      put(11, x, y, 0);
      const arm = .17 + (side ? .08 : 2.32) * lift;
      const forearm = arm + (side ? 0 : .48) * lift;
      for (const [i, length, angle, z] of [[13,.28,arm,0], [15,.235,forearm,-.045], [19,.12,forearm,-.07]]) {
        x += length * Math.sin(angle);
        y += length * Math.cos(angle);
        put(i, x, y, z);
      }
    }
    const lm = world.map(({ x, y }) => ({ x: .5 + .4 * x, y: .53 + .4 * y }));
    check.push({ t, lm, world });
  }
  return check.result(true);
}

export function movementTable(values, summary = false) {
  function cell(key) {
    const value = values[key];
    if (value == null) return summary ? '<span class="muted">Too little data</span>' : "—";
    if (!summary) return `${value}°`;
    const { min, max, ms } = value;
    return `<strong>${min}° to ${max}°</strong>
      <span class="angle-bar" aria-hidden="true"><i style="left:${min / 1.8}%;right:${100 - max / 1.8}%"></i></span>
      <small>${max - min}° change<br>${(ms / 1000).toFixed(1)} s tracked</small>`;
  }
  const rows = Object.entries(joints).map(([key, label]) =>
    `<tr><th scope="row">${label}</th><td>${cell(key + "_L")}</td><td>${cell(key + "_R")}</td></tr>`);
  return `<table class="angle-table">
    <thead><tr><th>Angle</th><th>Your left</th><th>Your right</th></tr></thead>
    <tbody>${rows.join("")}<tr><th scope="row">Torso lean</th><td colspan="2">${cell("torso_lean")}</td></tr></tbody>
  </table>`;
}

export function movementHighlight(ranges) {
  if (!Object.keys(ranges).length) return "Some body points were visible, but there was too little data for a 3D angle.";
  const changes = Object.entries(ranges).map(([key, { min, max }]) => {
    const side = key.endsWith("_L") ? "left" : "right";
    const name = key === "torso_lean" ? "torso lean" : `${side} ${joints[key.slice(0, -2)].toLowerCase()}`;
    return { name, change: max - min };
  });
  const largest = Math.max(...changes.map(row => row.change));
  if (!largest) return "Tracked angles stayed steady to the nearest degree.";
  const names = changes.filter(row => row.change === largest).map(row => row.name);
  return `The largest observed range was ${largest}° for ${names.join(", ")}.`;
}
