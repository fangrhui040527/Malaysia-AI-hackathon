import { movementAngles } from "./angles.js";

const joints = {
  shoulder_elev: "Arm lift",
  elbow_flex: "Elbow bend",
  hip_flex: "Hip bend",
  knee_flex: "Knee bend",
};

// Keep three readings per angle to reject isolated spikes. Only adjacent, visible
// samples contribute tracking time, so a gap cannot qualify an unmeasured joint.
export function createMovementCheck() {
  const readings = new Map();
  const ranges = {};
  let lastTime = -Infinity;

  function push({ t, lm, world }) {
    if (!Number.isFinite(t) || t <= lastTime) return {};
    const dt = t - lastTime;
    lastTime = t;
    const raw = movementAngles(lm, world);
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
      const degrees = Math.round([...recent].sort((a, b) => a - b)[1]);
      current[key] = degrees;
      range.min = Math.min(range.min, degrees);
      range.max = Math.max(range.max, degrees);
      if (range.ms >= 1000) ranges[key] = range;
    }
    return current;
  }

  return { push, ranges };
}

// Synthetic example, including a knee that was out of view.
export function demoMovement() {
  const range = (min, max, ms = 12000) => ({ min, max, ms });
  return { mode: "general", demo: true, ranges: {
    shoulder_elev_L: range(9, 142), shoulder_elev_R: range(12, 64),
    elbow_flex_L: range(8, 94), elbow_flex_R: range(6, 88),
    hip_flex_L: range(4, 58), hip_flex_R: range(5, 52),
    knee_flex_L: range(3, 68, 7400), torso_lean: range(2, 22),
  } };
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
