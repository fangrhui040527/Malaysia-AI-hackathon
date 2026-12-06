// Rule engine: rep metrics (from the session engine) + data/rules.json -> Flag[] (contract.js typedef).
// Pure, no DOM. Unit-tested with `node --test tests/js/rules.test.mjs`.
// Rules fire on repeated reps, never one frame: webcam angles carry about ±8° error.

export const LEVEL_RANK = { ok: 0, watch: 1, check: 2 };

// Bones each metric family loads, for flags that come from symmetry or fatigue rather than a rule row.
export const METRIC_BONES = {
  knee_valgus: ["patella", "tibia", "femur"],
  knee_flex: ["patella", "tibia"],
  hip_flex: ["femur", "pelvis"],
  ankle_roll: ["fibula", "foot"],
  shoulder_elev: ["humerus", "scapula"],
  elbow_flex: ["ulna", "radius"],
  wrist_height: ["humerus"],
  overstride: ["tibia", "patella"],
};
// Unpaired bones for metrics with no side.
export const METRIC_BONES_MID = { trunk_ext: ["L4", "L5", "sacrum"], trunk_lat: ["L4", "L5", "T12"], cadence: [] };
// For these metrics the larger value is the worse side; for the rest (bend, reach) the smaller one is.
const WORSE_HIGH = new Set(["knee_valgus", "ankle_roll", "overstride"]);
// Joints whose left/right balance each drill actually tests. Others (an elbow during a posture hold) are noise.
export const SYMMETRY_METRICS = {
  lunge: ["knee_valgus", "knee_flex", "hip_flex", "ankle_roll"],
  jump_land: ["knee_valgus", "knee_flex"],
  serve: [],
  gait: ["knee_flex", "overstride"],
  overhead_reach: ["shoulder_elev", "elbow_flex"],
  balance: [],
  hold_side: [],
  hold_front: ["knee_valgus"],
};
// A left/right gap smaller than this is within webcam error (about ±8°), whatever the percentage.
const MIN_GAP = { overstride: 0.05, wrist_height: 0.05 };
const MIN_GAP_DEG = 6;
// Metrics the webcam measures poorly: symmetry flags on them never go above watch.
const LOW_CONFIDENCE = new Set(["ankle_roll"]);
// Words for metric families in symmetry titles.
export const METRIC_WORDS = {
  knee_valgus: "knee caving in", knee_flex: "knee bend", hip_flex: "hip bend", ankle_roll: "ankle roll",
  shoulder_elev: "overhead reach", elbow_flex: "elbow bend", wrist_height: "hand height", overstride: "stride length",
};

function bonesFor(base, side) {
  if (METRIC_BONES_MID[base]) return METRIC_BONES_MID[base];
  const sides = side ? [side] : ["L", "R"];
  return (METRIC_BONES[base] ?? []).flatMap((b) => sides.map((s) => `${b}_${s}`));
}

// Drill -> the metric whose drift means form is breaking down (matches docs/codex/task-b-live-session.md).
export const FATIGUE_TITLES = {
  lunge: "Knee control fades over the set",
  jump_land: "Landings get worse over the set",
  serve: "Back arching grows over the set",
  gait: "Stride gets longer as you tire",
  overhead_reach: "Shoulder reach gap grows over the set",
};

export function ageBand(age, norms) {
  const n = Number(age);
  if (!Number.isFinite(n)) return "adult";
  return norms.bands.find((b) => n >= b.min && n <= b.max)?.id ?? (n < 6 ? "child" : "adult");
}

export async function loadTables(base = "data") {
  const names = ["rules", "norms", "evidence", "outlook", "exercises"];
  const out = {};
  await Promise.all(names.map(async (n) => {
    const r = await fetch(`${base}/${n}.json`);
    if (!r.ok) throw new Error(`could not load ${n}.json`);
    out[n] = await r.json();
  }));
  return out;
}

export function rulesFor(mode, drill, tables) {
  return tables.rules.rules.filter((r) => r.modes.includes(mode) && r.drill === drill);
}

// Watch/check thresholds for a rule: fixed in the row, or from norms.json for the user's age band.
export function thresholds(rule, ctx) {
  if (!rule.norm) return { watch: rule.watch, check: rule.check };
  const table = ctx.tables.norms.norms[rule.norm];
  const band = ageBand(ctx.age, ctx.tables.norms);
  const t = table[band] ?? table.all;
  return { watch: t.watch, check: t.check, band, extrapolated: !!t.extrapolated };
}

function beyond(value, limit, op) {
  return op === ">" ? value > limit : value < limit;
}

export function levelFor(value, rule, th) {
  if (!Number.isFinite(value)) return "ok";
  let level = beyond(value, th.check, rule.op) ? "check" : beyond(value, th.watch, rule.op) ? "watch" : "ok";
  if (rule.confidence === "low" && level === "check") level = "watch";
  return level;
}

// Reads a rule metric from one event's metrics. Returns [{ side, value }].
export function readMetric(rule, metrics, repSide) {
  const m = rule.metric;
  if (m.startsWith("diff:")) {
    const base = m.slice(5), L = metrics[`${base}_L`], R = metrics[`${base}_R`];
    if (!Number.isFinite(L) || !Number.isFinite(R)) return [];
    return [{ side: L < R ? "L" : "R", value: Math.abs(L - R) }];
  }
  if (m.startsWith("abs:")) {
    const v = metrics[m.slice(4)];
    return Number.isFinite(v) ? [{ side: null, value: Math.abs(v) }] : [];
  }
  if (!m.includes("{side}")) {
    const v = metrics[m];
    return Number.isFinite(v) ? [{ side: rule.side === "rep" ? repSide : null, value: v }] : [];
  }
  const sides = rule.side === "each" ? ["L", "R"] : repSide ? [repSide] : [];
  return sides.map((s) => ({ side: s, value: metrics[m.replace("{side}", s)] })).filter((x) => Number.isFinite(x.value));
}

const fill = (list, side) => list.map((b) => b.replace("{side}", side ?? "")).filter((b) => !b.endsWith("_"));

function makeFlag(rule, side, level, value, th, count, outOf, ctx) {
  const simple = !!ctx.simple;
  return {
    rule: rule.id, level, side, bones: fill(rule.bones, side),
    metric: rule.metric.replace("{side}", side ?? ""), value: Math.round(value * 100) / 100,
    threshold: level === "check" ? th.check : th.watch, count, outOf, unit: rule.unit ?? "",
    title: simple ? rule.title_simple : rule.title, cue: simple ? rule.cue_simple : rule.cue,
    evidence: rule.evidence, outlook: rule.outlook, confidence: rule.confidence ?? "normal",
    ...(th.band ? { band: th.band, extrapolated: th.extrapolated } : {}),
  };
}

/** Live check of one event in one rep. Used for the spoken cue; final flags come from evaluateSession. */
export function evaluateEvent(rep, event, ctx) {
  const ev = rep.events?.[event];
  if (!ev) return [];
  const flags = [];
  for (const rule of rulesFor(ctx.mode, rep.drill, ctx.tables)) {
    if (rule.event !== event) continue;
    const th = thresholds(rule, ctx);
    for (const { side, value } of readMetric(rule, ev.metrics, rep.side)) {
      const level = levelFor(value, rule, th);
      if (level !== "ok") flags.push(makeFlag(rule, side, level, value, th, 1, 1, ctx));
    }
  }
  return flags;
}

/** Session check: a rule fires when min_count of its last of_last reps cross the threshold. */
export function evaluateSession(reps, ctx) {
  const flags = [];
  const drills = [...new Set(reps.map((r) => r.drill))];
  for (const drill of drills) {
    const usable = reps.filter((r) => r.drill === drill && r.quality?.ok !== false);
    for (const rule of rulesFor(ctx.mode, drill, ctx.tables)) {
      const th = thresholds(rule, ctx);
      const bySide = new Map();
      for (const rep of usable) {
        const ev = rep.events?.[rule.event];
        if (!ev) continue;
        for (const { side, value } of readMetric(rule, ev.metrics, rep.side)) {
          const key = side ?? "-";
          if (!bySide.has(key)) bySide.set(key, []);
          bySide.get(key).push(value);
        }
      }
      for (const [key, all] of bySide) {
        const values = all.slice(-rule.of_last);
        const levels = values.map((v) => levelFor(v, rule, th));
        const checks = levels.filter((l) => l === "check").length;
        const hits = levels.filter((l) => l !== "ok").length;
        const level = checks >= rule.min_count ? "check" : hits >= rule.min_count ? "watch" : "ok";
        if (level === "ok") continue;
        const flagged = values.filter((_, i) => levels[i] !== "ok");
        flags.push(makeFlag(rule, key === "-" ? null : key, level, median(flagged), th,
          level === "check" ? checks : hits, values.length, ctx));
      }
    }
  }
  return sortFlags(flags);
}

/** Turns the engine's symmetry() result into flags. With a drill, only the joints that drill tests count. */
export function symmetryFlags(sym, ctx, drill = null) {
  const out = [];
  const allowed = drill ? new Set(SYMMETRY_METRICS[drill] ?? []) : null;
  for (const [base, s] of Object.entries(sym ?? {})) {
    if (allowed && !allowed.has(base)) continue;
    if (!s || s.level === "ok" || !LEVEL_RANK[s.level]) continue;
    if (Number.isFinite(s.L) && Number.isFinite(s.R) && Math.abs(s.L - s.R) < (MIN_GAP[base] ?? MIN_GAP_DEG)) continue;
    const side = WORSE_HIGH.has(base) === (s.L > s.R) ? "L" : "R";
    const bones = bonesFor(base, side);
    const low = LOW_CONFIDENCE.has(base);
    const level = low ? "watch" : s.level;
    out.push({
      rule: `symmetry.${base}`, level, side, bones, metric: base, value: Math.round(s.diffPct),
      threshold: level === "check" ? 25 : 15, count: 1, outOf: 1, unit: "% difference between sides",
      title: ctx.simple ? "Left and right sides don't match" : `Left/right difference in ${METRIC_WORDS[base] ?? base.replace(/_/g, " ")}`,
      cue: ctx.simple ? "Try to move both sides the same." : "Work the weaker side to even it up.",
      evidence: ["Janisch2026"], outlook: "asymmetry", confidence: low ? "low" : "normal",
    });
  }
  return out;
}

/** Turns the engine's fatigue() result into a flag (or null). */
export function fatigueFlag(f, drill, ctx) {
  if (!f || f.level === "ok" || !LEVEL_RANK[f.level]) return null;
  const base = String(f.metric).replace(/_(L|R)$/, "");
  const side = /_(L|R)$/.exec(String(f.metric))?.[1] ?? null;
  const bones = bonesFor(base, side);
  return {
    rule: `fatigue.${drill}`, level: f.level, side, bones, metric: f.metric, value: Math.round(f.drift * 100),
    threshold: f.level === "check" ? 50 : 30, count: 1, outOf: 1, unit: "% change over the set", fromRep: f.repIndex,
    title: ctx.simple ? "Your form got worse as you got tired" : (FATIGUE_TITLES[drill] ?? "Form breaks down with fatigue"),
    cue: ctx.simple ? "Take a break!" : "Form is breaking down. Take a break.",
    evidence: ["IOCLoad2016"], outlook: null, confidence: "normal",
  };
}

/** Rule flags plus symmetry and fatigue flags. A symmetry flag on bones a rule already flagged adds nothing, so it goes. */
export function mergeFlags(ruleFlags, extraFlags = []) {
  const covered = new Set(ruleFlags.flatMap((f) => f.bones));
  const extra = extraFlags.filter(Boolean)
    .filter((f) => !f.rule.startsWith("symmetry.") || !f.bones.every((b) => covered.has(b)));
  return sortFlags([...ruleFlags, ...extra]);
}

// Order: level, then measured-well before rough estimates, then rule flags before symmetry/fatigue, then how often.
export function sortFlags(flags) {
  const derived = (f) => (f.rule.startsWith("symmetry.") || f.rule.startsWith("fatigue.") ? 1 : 0);
  const rough = (f) => (f.confidence === "low" ? 1 : 0);
  return [...flags].sort((a, b) => LEVEL_RANK[b.level] - LEVEL_RANK[a.level] || rough(a) - rough(b)
    || derived(a) - derived(b) || b.count / b.outOf - a.count / a.outOf);
}

/** Highest level per bone across flags: what the 3D viewer lights up. */
export function boneHighlights(flags) {
  const best = new Map();
  for (const f of flags) {
    for (const bone of f.bones) {
      const cur = best.get(bone);
      if (!cur || LEVEL_RANK[f.level] > LEVEL_RANK[cur.level]) best.set(bone, { bone, level: f.level, label: f.title });
    }
  }
  return [...best.values()];
}

/** Exercises allowed for these flags and safety answers. Red flags: none at all. */
export function allowedExercises(flags, safety, tables, { kids = false } = {}) {
  if (Object.values(safety?.red_flags ?? {}).some(Boolean)) return [];
  const conditions = new Set(Object.entries(safety?.conditions ?? {}).filter(([, v]) => v).map(([k]) => k));
  const targets = new Set(flags.map((f) => f.outlook).filter(Boolean));
  if (flags.some((f) => f.rule.startsWith("symmetry."))) targets.add("asymmetry");
  return tables.exercises.exercises.filter((e) =>
    e.targets.some((t) => targets.has(t))
    && !e.avoid_if.some((c) => conditions.has(c))
    && (kids ? e.kids_ok : !e.kids_only));
}

function median(values) {
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
