import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { demoSession } from "../../spine_service/static/body/demo.js";
import { evaluateSession, fatigueFlag, mergeFlags, symmetryFlags } from "../../spine_service/static/body/rules.js";
import { BONE_IDS, DRILLS, METRICS, MODES } from "../../spine_service/static/body/contract.js";

const dataDir = new URL("../../spine_service/static/body/data/", import.meta.url);
const load = (n) => JSON.parse(readFileSync(fileURLToPath(new URL(`${n}.json`, dataDir)), "utf8"));
const tables = Object.fromEntries(["rules", "norms", "evidence", "outlook", "exercises"].map((n) => [n, load(n)]));

function flagsFor(mode, age = 30) {
  const ctx = { mode, age, simple: false, tables };
  const s = demoSession(mode);
  const rule = s.blocks.flatMap((b) => evaluateSession(b.reps, ctx));
  const extra = s.blocks.flatMap((b) => [...symmetryFlags(b.symmetry, ctx, b.drill), fatigueFlag(b.fatigue, b.drill, ctx)]);
  return mergeFlags(rule, extra);
}

test("demo reps follow the contract", () => {
  for (const mode of Object.keys(MODES)) {
    const s = demoSession(mode);
    assert.deepEqual(s.blocks.map((b) => b.drill), MODES[mode].drills);
    for (const b of s.blocks) {
      for (const rep of b.reps) {
        assert.deepEqual(Object.keys(rep.events).sort(), [...DRILLS[b.drill].events].sort(), `${mode} ${b.drill} events`);
        for (const ev of Object.values(rep.events)) {
          for (const m of Object.keys(ev.metrics)) assert.ok(METRICS[m], `${b.drill}: unknown metric ${m}`);
        }
      }
    }
  }
});

test("every demo mode shows at least one flag, on real bones", () => {
  for (const mode of Object.keys(MODES)) {
    const flags = flagsFor(mode, mode === "kids" ? 10 : 30);
    assert.ok(flags.length > 0, `${mode}: no flags`);
    for (const f of flags) for (const b of f.bones) assert.ok(BONE_IDS.includes(b), `${mode}: bone ${b}`);
  }
});

test("demo is deterministic", () => {
  assert.deepEqual(demoSession("badminton"), demoSession("badminton"));
});

test("badminton demo: right knee flagged, fatigue fires, duplicate symmetry flag dropped", () => {
  const flags = flagsFor("badminton");
  const knee = flags.find((f) => f.rule === "lunge.knee_valgus");
  assert.equal(knee.side, "R");
  assert.ok(flags.some((f) => f.rule === "fatigue.lunge"));
  assert.ok(!flags.some((f) => f.rule === "symmetry.knee_valgus"), "rule flag already covers those bones");
});

test("flag order: level, then well-measured, then rule flags before fatigue", () => {
  assert.equal(flagsFor("tennis")[0].rule, "serve.lumbar_extension");
  const order = flagsFor("basketball").map((f) => f.rule);
  assert.ok(order.indexOf("fatigue.jump_land") > order.indexOf("jump.stiff_landing"));
});

test("symmetry flags on low-confidence metrics stay at watch", () => {
  const ctx = { mode: "badminton", simple: false, tables };
  const [f] = symmetryFlags({ ankle_roll: { L: 3, R: 12, diffPct: 75, level: "check" } }, ctx);
  assert.equal(f.level, "watch");
  assert.equal(f.confidence, "low");
  assert.match(f.title, /ankle roll/);
  assert.equal(symmetryFlags({ knee_valgus: { L: 5, R: 8, diffPct: 37, level: "check" } }, ctx).length, 0, "3° gap is noise");
  const elbow = { elbow_flex: { L: 10, R: 30, diffPct: 66, level: "check" } };
  assert.equal(symmetryFlags(elbow, ctx, "hold_front").length, 0, "elbows don't matter in a posture hold");
  assert.equal(symmetryFlags(elbow, ctx, "overhead_reach").length, 1);
});

test("demo lunge poses the back leg, and symmetry compares only the front legs", () => {
  const block = demoSession("badminton").blocks.find((b) => b.drill === "lunge");
  for (const rep of block.reps) {
    const back = rep.side === "L" ? "R" : "L";
    const m = rep.events.bottom.metrics;
    assert.ok(m[`hip_flex_${back}`] < 0, "back hip extended");
    assert.ok(m[`hip_flex_${rep.side}`] > 60, "front hip bent");
  }
  const { L, R } = block.symmetry.knee_flex;
  assert.ok(L > 90 && R > 90, `front knees only: ${L} / ${R}`);
});
