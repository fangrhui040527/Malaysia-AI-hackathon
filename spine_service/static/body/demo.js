// Synthetic sessions so every results screen works without a camera or the live engine (Codex task B).
// Pure, no DOM. Values are made up to show each mode's typical flags; the UI labels them "Demo data".
import { DRILLS, MODES } from "./contract.js";

// Small seeded random generator so a demo looks the same every time.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round = (v, d = 1) => Math.round(v * 10 ** d) / 10 ** d;

// Per drill: how many reps, which side each rep is, and the metrics at each event.
// n(mean, spread) = noisy value; i = rep index; k = 0..1 progress through the set (fatigue).
const SCRIPTS = {
  lunge: {
    reps: 12,
    side: (i) => (i % 2 ? "L" : "R"),
    events: (side, i, k, n) => ({
      bottom: side === "R"
        ? { knee_flex_R: n(96, 5), knee_valgus_R: n(11 + 10 * k, 1), ankle_roll_R: n(8, 3), hip_flex_R: n(88, 5), knee_flex_L: 86 + (i % 3) * 2, hip_flex_L: -10 - (i % 3) * 2, trunk_lat: n(4, 2) }
        : { knee_flex_L: n(94, 5), knee_valgus_L: n(4, 1.5), ankle_roll_L: n(7, 2), hip_flex_L: n(86, 5), knee_flex_R: 86 + (i % 3) * 2, hip_flex_R: -10 - (i % 3) * 2, trunk_lat: n(-2, 2) },
    }),
  },
  jump_land: {
    reps: 8,
    side: () => null,
    events: (_s, i, k, n) => ({
      contact: { knee_flex_L: n(22, 4), knee_flex_R: n(24, 4), knee_valgus_L: n(6, 2), knee_valgus_R: n(4, 2), hip_height: n(0.18, 0.02, 2) },
      deepest: { knee_flex_L: n(58 - 8 * k, 5), knee_flex_R: n(66, 5), knee_valgus_L: n(11 + 5 * k, 1.5), knee_valgus_R: n(5, 1.5), hip_flex_L: 52 + (i % 3) * 3, hip_flex_R: 54 + (i % 2) * 3, trunk_ext: -20, absorb_ms: n(170, 25, 0) },
    }),
  },
  serve: {
    reps: 12,
    side: () => "R",
    events: (_s, i, k, n) => ({
      trophy: { trunk_ext: n(26 + 12 * k, 2), trunk_lat: n(14, 3), shoulder_elev_R: n(120, 6) },
      contact: { shoulder_elev_R: n(138, 6), elbow_flex_R: n(18, 5), wrist_height_R: n(1.35, 0.05, 2), trunk_ext: n(12, 3) },
    }),
  },
  gait: {
    reps: 20,
    side: (i) => (i % 2 ? "L" : "R"),
    events: (side, i, k, n) => ({
      strike: { overstride: n(0.29 + 0.06 * k, 0.03, 2), cadence: n(154, 3, 0), [`knee_flex_${side}`]: n(9, 3), trunk_ext: n(-4, 2) },
    }),
  },
  overhead_reach: {
    reps: 8,
    side: () => null,
    events: (_s, i, k, n) => ({ top: { shoulder_elev_L: n(171, 3), shoulder_elev_R: n(154 - 4 * k, 3), trunk_ext: n(6, 2) } }),
  },
  balance: {
    reps: 2,
    side: (i) => (i ? "L" : "R"),
    events: (side, i, k, n) => ({ hold: { sway: side === "L" ? n(0.1, 0.01, 3) : n(0.05, 0.01, 3), pelvis_drop: n(side === "L" ? 3 : 1, 1) } }),
  },
  hold_side: {
    reps: 1,
    side: () => null,
    events: (_s, i, k, n) => ({ hold: { cva: n(43, 1), neck_fwd: n(19, 2), trunk_ext: n(2, 1) } }),
  },
  hold_front: {
    reps: 1,
    side: () => null,
    events: (_s, i, k, n) => ({
      hold: { shoulder_tilt: n(3, 0.5), pelvis_drop: n(1.2, 0.5), trunk_lat: n(2.5, 1), knee_valgus_L: n(6, 1), knee_valgus_R: n(7, 1) },
    }),
  },
};

// Which metric the live engine watches for fatigue, per drill (task B), and which way is worse.
const FATIGUE_KEY = {
  lunge: { event: "bottom", metric: (r) => `knee_valgus_${r.side}`, higherWorse: true },
  jump_land: { event: "deepest", metric: () => "knee_valgus_L", higherWorse: true },
  serve: { event: "trophy", metric: () => "trunk_ext", higherWorse: true },
  gait: { event: "strike", metric: () => "overstride", higherWorse: true },
};

// Engine-style symmetry: compare L and R means of each sided metric across the reps' events.
function symmetry(reps) {
  const sums = {};
  for (const rep of reps) {
    const only = DRILLS[rep.drill]?.side ? rep.side : null;
    for (const ev of Object.values(rep.events)) {
      for (const [key, v] of Object.entries(ev.metrics)) {
        const m = /^(.+)_(L|R)$/.exec(key);
        if (!m || !Number.isFinite(v) || (only && m[2] !== only)) continue;
        sums[m[1]] ??= { L: [], R: [] };
        sums[m[1]][m[2]].push(v);
      }
    }
  }
  const out = {};
  for (const [base, { L, R }] of Object.entries(sums)) {
    if (!L.length || !R.length) continue;
    const mL = mean(L), mR = mean(R), big = Math.max(Math.abs(mL), Math.abs(mR));
    if (big < 5) continue; // tiny angles: a percentage gap means nothing
    const diffPct = (Math.abs(mL - mR) / big) * 100;
    out[base] = { L: round(mL), R: round(mR), diffPct: round(diffPct), level: diffPct >= 25 ? "check" : diffPct >= 15 ? "watch" : "ok" };
  }
  return out;
}

function fatigue(drill, reps) {
  const key = FATIGUE_KEY[drill];
  if (!key || reps.length < 6) return null;
  const lead = reps.filter((r) => r.events[key.event]);
  // Lunges: watch the leg that is flagged most often (the right in the demo).
  const metricOf = (r) => key.metric(r);
  const target = drill === "lunge" ? "knee_valgus_R" : metricOf(lead[0]);
  const values = lead.map((r) => r.events[key.event].metrics[target]).filter(Number.isFinite);
  if (values.length < 6) return null;
  const firstAvg = mean(values.slice(0, 3)), lastAvg = mean(values.slice(-3));
  const drift = (key.higherWorse ? lastAvg - firstAvg : firstAvg - lastAvg) / Math.max(Math.abs(firstAvg), 1e-6);
  const level = drift >= 0.5 ? "check" : drift >= 0.3 ? "watch" : "ok";
  const repIndex = lead.find((r) => r.events[key.event].metrics[target] > firstAvg * 1.3)?.index ?? null;
  return { metric: target, firstAvg: round(firstAvg), lastAvg: round(lastAvg), drift: round(drift, 2), repIndex, level };
}

function mean(a) {
  return a.reduce((s, v) => s + v, 0) / a.length;
}

/** One drill's demo reps, in the contract Rep shape. */
export function demoReps(drill, seed = 7) {
  const script = SCRIPTS[drill];
  if (!script) throw new Error(`no demo script for drill ${drill}`);
  const rand = rng(seed + drill.length * 131);
  const n = (m, spread, d = 1) => round(m + (rand() * 2 - 1) * spread, d);
  const reps = [];
  let t = 0;
  for (let i = 0; i < script.reps; i++) {
    const side = script.side(i);
    const k = script.reps > 1 ? i / (script.reps - 1) : 0;
    const byEvent = script.events(side, i, k, n);
    const dur = drill === "gait" ? 360 : drill.startsWith("hold") || drill === "balance" ? 5000 : 1400;
    const events = {};
    const peak = {};
    Object.entries(byEvent).forEach(([name, metrics], j) => {
      events[name] = { t: t + Math.round(dur * (0.4 + 0.2 * j)), metrics };
      for (const [m, v] of Object.entries(metrics)) {
        if (!(m in peak) || Math.abs(v) > Math.abs(peak[m])) peak[m] = v;
      }
    });
    reps.push({ drill, index: i + 1, side, tStart: t, tEnd: t + dur, events, peak, quality: { view: DRILLS[drill].view, visibility: 0.93, ok: true } });
    t += dur + 300;
  }
  return reps;
}

/** A whole demo session for a mode: one block per drill, like several session.end() results. */
export function demoSession(mode, seed = 7) {
  const drills = MODES[mode]?.drills;
  if (!drills) throw new Error(`unknown mode ${mode}`);
  const blocks = drills.map((drill) => {
    const reps = demoReps(drill, seed);
    return { mode, drill, reps, symmetry: symmetry(reps), fatigue: fatigue(drill, reps), durationMs: reps.at(-1).tEnd };
  });
  return { mode, demo: true, blocks };
}
