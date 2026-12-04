import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  ageBand, allowedExercises, boneHighlights, evaluateEvent, evaluateSession, fatigueFlag, readMetric,
  symmetryFlags, thresholds,
} from "../../spine_service/static/body/rules.js";
import { BONE_IDS, DRILLS, METRICS, MODES } from "../../spine_service/static/body/contract.js";

const dataDir = new URL("../../spine_service/static/body/data/", import.meta.url);
const load = (n) => JSON.parse(readFileSync(fileURLToPath(new URL(`${n}.json`, dataDir)), "utf8"));
const tables = Object.fromEntries(["rules", "norms", "evidence", "outlook", "exercises"].map((n) => [n, load(n)]));
const ctx = (mode, extra = {}) => ({ mode, age: 30, simple: false, tables, ...extra });

const rep = (drill, index, side, event, metrics, ok = true) => ({
  drill, index, side, tStart: index * 1000, tEnd: index * 1000 + 900,
  events: { [event]: { t: index * 1000 + 400, metrics } }, peak: metrics, quality: { view: "front", visibility: 0.9, ok },
});

test("tables reference only known bones, metrics, drills, modes, evidence and outlooks", () => {
  const metricBase = (m) => m.replace(/^(abs|diff):/, "").replace("{side}", "L");
  for (const r of tables.rules.rules) {
    for (const mode of r.modes) assert.ok(MODES[mode], `${r.id}: mode ${mode}`);
    assert.ok(DRILLS[r.drill], `${r.id}: drill`);
    assert.ok(DRILLS[r.drill].events.includes(r.event), `${r.id}: event ${r.event}`);
    const base = metricBase(r.metric);
    assert.ok(METRICS[base] || METRICS[`${base}_L`], `${r.id}: metric ${r.metric}`);
    for (const b of r.bones) for (const s of ["L", "R"]) assert.ok(BONE_IDS.includes(b.replace("{side}", s)), `${r.id}: bone ${b}`);
    for (const e of r.evidence) assert.ok(tables.evidence[e], `${r.id}: evidence ${e}`);
    assert.ok(tables.outlook.items[r.outlook], `${r.id}: outlook ${r.outlook}`);
    assert.ok(r.norm ? tables.norms.norms[r.norm] : Number.isFinite(r.watch) && Number.isFinite(r.check), `${r.id}: thresholds`);
    assert.ok(r.min_count <= r.of_last, `${r.id}: min_count`);
  }
  for (const o of Object.values(tables.outlook.items)) for (const s of o.sources) assert.ok(tables.evidence[s], s);
  const conditions = Object.keys(tables.exercises.conditions);
  for (const e of tables.exercises.exercises) {
    for (const t of e.targets) assert.ok(tables.outlook.items[t], `${e.id}: target ${t}`);
    for (const s of e.evidence) assert.ok(tables.evidence[s], `${e.id}: evidence ${s}`);
    for (const c of e.avoid_if) assert.ok(conditions.includes(c), `${e.id}: condition ${c}`);
  }
  for (const outlook of Object.keys(tables.outlook.items)) {
    assert.ok(tables.exercises.exercises.some((e) => e.targets.includes(outlook)), `no exercise for ${outlook}`);
  }
});

test("every sport mode has at least one rule", () => {
  for (const mode of Object.keys(MODES)) assert.ok(tables.rules.rules.some((r) => r.modes.includes(mode)), mode);
});

test("age bands and norm thresholds", () => {
  assert.equal(ageBand(8, tables.norms), "child");
  assert.equal(ageBand(13, tables.norms), "preteen");
  assert.equal(ageBand(40, tables.norms), "adult");
  assert.equal(ageBand(70, tables.norms), "senior");
  assert.equal(ageBand(undefined, tables.norms), "adult");
  const knee = tables.rules.rules.find((r) => r.id === "posture.knee_valgus");
  // Knock-knee up to 12° is normal at 2-11: a child's threshold must be looser than an adult's.
  assert.ok(thresholds(knee, ctx("kids", { age: 8 })).watch > thresholds(knee, ctx("posture", { age: 30 })).watch);
});

test("readMetric handles sided, each, abs and diff metrics", () => {
  const byId = (id) => tables.rules.rules.find((r) => r.id === id);
  assert.deepEqual(readMetric(byId("lunge.knee_valgus"), { knee_valgus_R: 14, knee_valgus_L: 3 }, "R"), [{ side: "R", value: 14 }]);
  assert.deepEqual(readMetric(byId("jump.knee_valgus"), { knee_valgus_R: 14, knee_valgus_L: 3 }, null).map((x) => x.side), ["L", "R"]);
  assert.deepEqual(readMetric(byId("posture.shoulder_tilt"), { shoulder_tilt: -3 }, null), [{ side: null, value: 3 }]);
  assert.deepEqual(readMetric(byId("reach.asymmetry"), { shoulder_elev_L: 170, shoulder_elev_R: 150 }, null), [{ side: "R", value: 20 }]);
  assert.deepEqual(readMetric(byId("lunge.knee_valgus"), { knee_valgus_L: 9 }, "R"), []);
});

test("live event check flags one bad lunge immediately", () => {
  const flags = evaluateEvent(rep("lunge", 0, "R", "bottom", { knee_valgus_R: 16, ankle_roll_R: 2 }), "bottom", ctx("badminton"));
  assert.equal(flags.length, 1);
  assert.equal(flags[0].level, "check");
  assert.deepEqual(flags[0].bones, ["patella_R", "tibia_R", "femur_R"]);
  assert.match(flags[0].cue, /Knee in/);
});

test("session flag needs repeated reps", () => {
  const few = [16, 4, 5, 3, 4, 2, 5, 3, 4, 5].map((v, i) => rep("lunge", i, "R", "bottom", { knee_valgus_R: v }));
  assert.equal(evaluateSession(few, ctx("badminton")).length, 0, "one bad rep in ten is not a pattern");
  const many = [12, 13, 4, 16, 11, 5, 12, 3, 4, 5].map((v, i) => rep("lunge", i, "R", "bottom", { knee_valgus_R: v }));
  const [flag] = evaluateSession(many, ctx("badminton"));
  assert.equal(flag.rule, "lunge.knee_valgus");
  assert.equal(flag.level, "watch");
  assert.equal(flag.count, 5);
  assert.equal(flag.outOf, 10);
  assert.equal(flag.value, 12);
});

test("sides are judged separately and bad-quality reps are ignored", () => {
  const reps = [];
  for (let i = 0; i < 10; i++) reps.push(rep("lunge", i, i % 2 ? "L" : "R", "bottom", { [`knee_valgus_${i % 2 ? "L" : "R"}`]: i % 2 ? 3 : 17 }));
  const flags = evaluateSession(reps, ctx("badminton"));
  assert.equal(flags.length, 1);
  assert.equal(flags[0].side, "R");
  assert.equal(flags[0].level, "check");
  const hidden = reps.map((r) => ({ ...r, quality: { ...r.quality, ok: false } }));
  assert.equal(evaluateSession(hidden, ctx("badminton")).length, 0);
});

test("low-confidence rules never go above watch", () => {
  const reps = [30, 30, 30, 30, 30].map((v, i) => rep("lunge", i, "L", "bottom", { ankle_roll_L: v }));
  const flag = evaluateSession(reps, ctx("badminton")).find((f) => f.rule === "lunge.ankle_roll");
  assert.equal(flag.level, "watch");
});

test("forward head uses age norms and simple words", () => {
  const r = [rep("hold_side", 0, null, "hold", { cva: 44 })];
  const adult = evaluateSession(r, ctx("posture", { age: 30 }));
  assert.equal(adult[0].level, "watch");
  const kid = evaluateSession(r, ctx("kids", { age: 12, simple: true }));
  assert.equal(kid[0].level, "watch");
  assert.equal(kid[0].title, "Head pokes forward");
  assert.equal(kid[0].band, "preteen");
  assert.equal(evaluateSession([rep("hold_side", 0, null, "hold", { cva: 52 })], ctx("posture")).length, 0);
});

test("running cadence and swimming reach gap", () => {
  const strikes = Array.from({ length: 20 }, (_, i) => rep("gait", i, i % 2 ? "L" : "R", "strike", { cadence: 148, overstride: 0.2 }));
  const run = evaluateSession(strikes, ctx("running"));
  assert.deepEqual(run.map((f) => f.rule), ["gait.low_cadence"]);
  assert.equal(run[0].level, "check");
  const reaches = Array.from({ length: 8 }, (_, i) => rep("overhead_reach", i, null, "top", { shoulder_elev_L: 172, shoulder_elev_R: 150 }));
  const swim = evaluateSession(reaches, ctx("swimming"));
  const gap = swim.find((f) => f.rule === "reach.asymmetry");
  assert.equal(gap.side, "R");
  assert.equal(gap.level, "check");
  assert.ok(gap.bones.includes("humerus_R"));
});

test("symmetry and fatigue become flags on the right side", () => {
  const sym = symmetryFlags({ knee_valgus: { L: 4, R: 12, diffPct: 66, level: "check" }, shoulder_elev: { L: 170, R: 168, diffPct: 1, level: "ok" } }, ctx("badminton"));
  assert.equal(sym.length, 1);
  assert.deepEqual(sym[0].bones, ["patella_R", "tibia_R", "femur_R"]);
  const fat = fatigueFlag({ metric: "knee_valgus_R", firstAvg: 5, lastAvg: 9, drift: 0.8, repIndex: 7, level: "check" }, "lunge", ctx("badminton"));
  assert.equal(fat.side, "R");
  assert.deepEqual(fat.bones, ["patella_R", "tibia_R", "femur_R"]);
  assert.equal(fatigueFlag(null, "lunge", ctx("badminton")), null);
  assert.deepEqual(fatigueFlag({ metric: "trunk_ext", drift: 0.4, level: "watch" }, "serve", ctx("tennis")).bones, ["L4", "L5", "sacrum"]);
});

test("bone highlights keep the worst level per bone", () => {
  const h = boneHighlights([
    { level: "watch", bones: ["tibia_R", "patella_R"], title: "a" },
    { level: "check", bones: ["patella_R"], title: "b" },
  ]);
  assert.deepEqual(h.find((x) => x.bone === "patella_R"), { bone: "patella_R", level: "check", label: "b" });
  assert.equal(h.find((x) => x.bone === "tibia_R").level, "watch");
});

test("exercise filter: targets, conditions, red flags, kids", () => {
  const flags = [{ rule: "lunge.knee_valgus", outlook: "knee_valgus" }];
  const ids = (list) => list.map((e) => e.id);
  const all = ids(allowedExercises(flags, {}, tables));
  assert.ok(all.includes("lateral_band_walk") && all.includes("glute_bridge"));
  assert.ok(!all.includes("chin_tuck"));
  assert.ok(!all.includes("active_play"), "kids-only rows are hidden for adults");
  assert.ok(!ids(allowedExercises(flags, { conditions: { pregnancy: true } }, tables)).includes("glute_bridge"));
  assert.deepEqual(allowedExercises(flags, { red_flags: { numbness: true } }, tables), []);
  assert.ok(ids(allowedExercises(flags, {}, tables, { kids: true })).includes("active_play"));
});
