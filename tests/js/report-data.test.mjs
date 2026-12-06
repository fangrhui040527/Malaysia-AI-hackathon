// Run: node --test tests/js/report-data.test.mjs
// Saving results to My reports and the downloads: what is kept, the bones table, the data file.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

// The store keeps reports in localStorage; a Map stands in for it here.
const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k), clear: () => mem.clear(),
};

const store = await import("../../spine_service/static/app/store.js");
const { bodyPayload, bonesTable, dataFile, fileName, spinePayload } = await import("../../spine_service/static/app/report-data.js");

const SUMMARY = {
  step: "summary", quality: { ok: true, issues: [] },
  regions: [{ id: "neck", status: "watch", angles: { forward_deg: 18 }, confidence: 0.9 },
    { id: "pelvis", status: "normal", angles: { tilt_deg: 9 }, confidence: 0.9 }],
  conditions: [{ id: "scoliosis", level: "likely", angle_deg: 24, pattern: "s_curve", evidence: ["S-shaped curve …"] },
    { id: "forward_head", level: "possible", angle_deg: 18, evidence: [] }],
  bones: { L5: [-3, 0, -2], T6: [2.4, 0, 1.2], skull: [5, 0, 0], C1: [0.2, 0, 0.1], pelvis: [0, 0, 0.8] },
  back_profile: [[0, 0], [3, 16], [5, 33], [6, 50], [5, 67], [3, 83], [0, 100]],
  side_bend: { left_deg: 28, right_deg: 16, difference_deg: 12 },
};

beforeEach(() => { mem.clear(); store.login("user@cuelab.demo", "demo1234", true); });

test("bones table runs head to pelvis with plain names and directions", () => {
  const rows = bonesTable(SUMMARY.bones);
  assert.deepEqual(rows.map((r) => r.name), ["Head", "Neck bone 1 (C1)", "Upper-back bone 6 (T6)", "Lower-back bone 5 (L5)", "Pelvis"]);
  assert.equal(rows[2].text, "2.4° forward · 1.2° to the left");
  assert.equal(rows[3].text, "3.0° back · 2.0° to the right");
  assert.equal(rows[1].text, "level");
  assert.deepEqual(bonesTable(undefined), []);
});

test("Save keeps the whole spine result once, even when pressed twice", () => {
  const payload = spinePayload(SUMMARY, { explanations: { neck: "Your head leans forward." }, skippedSteps: ["Walk"], scanId: "scan-1" });
  const r = store.saveResult("spine-result", payload, "scan-1");
  assert.equal(r.kind, "spine");
  assert.equal(r.level, "check");
  assert.deepEqual(r.payload.summary.bones, SUMMARY.bones);
  assert.deepEqual(r.payload.explanations, { neck: "Your head leans forward." });
  const again = store.saveResult("spine-result", payload, "scan-1");
  assert.equal(again.id, r.id);
  assert.equal(again.already, true);
  assert.equal(store.reports().filter((x) => x.key === "scan-1").length, 1);
});

test("nothing is saved when signed out, for demo data or for a failed scan", () => {
  assert.equal(store.cannotSave(spinePayload(SUMMARY)), null);
  assert.equal(store.cannotSave(bodyPayload({ mode: "tennis", demo: true })), "nothing-to-save");
  assert.equal(store.cannotSave(null), "nothing-to-save");
  store.logout();
  assert.equal(store.cannotSave(spinePayload(SUMMARY)), "signed-out");
  assert.equal(store.saveResult("spine-result", spinePayload(SUMMARY), "x"), null);
});

test("body results keep findings, stats, coach advice, exercises and answers", () => {
  const flags = [{ rule: "lunge.knee", level: "check", side: "R", title: "Knee caves in on the lunge", value: 16, threshold: 15,
    unit: "°", count: 4, outOf: 6, bones: ["patella_R"] }];
  const payload = bodyPayload({
    mode: "badminton", flags, stats: [{ value: "12", label: "repetitions checked" }],
    coach: { headline: "Knee caves in on the lunge.", outlook: { keep: ["a"], fix: ["b"], caveat: "c" }, refer_text: "",
      bones: [], source: "claude", extra: "dropped" },
    exercises: [{ name: "Hip lift (glute bridge)", why: "Strengthens the hips." }], answers: { age: 30, pain: ["knee_R"] },
  });
  const r = store.saveResult("body-result", payload, "body-1");
  assert.equal(r.title, "Badminton check");
  assert.equal(r.payload.coach.extra, undefined);
  const file = dataFile(r, "Aisyah Rahman", new Date("2026-12-06T10:00:00Z"));
  assert.equal(file.body.findings[0].level, "Check-up recommended");
  assert.equal(file.body.findings[0].side, "right side");
  assert.equal(file.body.findings[0].repetitions, "4 of 6");
  assert.deepEqual(file.body.exercises, [{ name: "Hip lift (glute bridge)", why: "Strengthens the hips." }]);
  assert.equal(file.spine, undefined);
});

test("the spine data file reads plainly and keeps the full record", () => {
  const r = store.saveResult("spine-result", spinePayload(SUMMARY, { skippedSteps: ["Walk"] }), "scan-2");
  const file = dataFile(r, "Aisyah Rahman", new Date("2026-12-06T10:00:00Z"));
  assert.equal(file.format, "CueLab report");
  assert.equal(file.version, 1);
  assert.match(file.note, /not a diagnosis/);
  assert.equal(file.report.overall, "Check-up recommended");
  assert.deepEqual(file.spine.conditions[0], { name: "Sideways curve of the spine (scoliosis)", level: "Check-up recommended",
    angle_deg: 24, details: ["S-shaped curve …"] });
  assert.deepEqual(file.spine.measurements[0], { area: "Neck", level: "Worth monitoring", values: { "forward lean": 18 } });
  assert.equal(file.spine.spine_bones.length, 5);
  assert.deepEqual(file.spine.side_bending, SUMMARY.side_bend);
  assert.deepEqual(file.spine.skipped_steps, ["Walk"]);
  assert.deepEqual(file.saved_record.summary, SUMMARY);
  assert.ok(file.findings.some((f) => f.finding.startsWith("Sideways curve of the spine (scoliosis)")));
});

test("download names are tidy", () => {
  assert.equal(fileName({ title: "Spine posture scan", date: "2026-12-06T09:30:00.000Z" }), "CueLab Spine posture scan 2026-12-06");
  assert.equal(fileName({ title: "Odd: name/with*chars", date: "2026-12-06" }), "CueLab Odd name with chars 2026-12-06");
});
