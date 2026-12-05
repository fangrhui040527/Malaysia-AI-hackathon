// Saved dashboard reports: general checks are saved and named, later parts (coach, explanations, History id)
// are added, and the report view shows the full spine and body details.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k),
};

const store = await import("../../spine_service/static/app/store.js");
const { renderReport, reportType } = await import("../../spine_service/static/app/report-view.js");

const GENERAL = {
  mode: "general", date: "2026-12-05T10:00:00Z", demo: false,
  ranges: { shoulder_elev_L: { min: 18, max: 150, ms: 2400 } }, positions: {},
  review: { areas: [{ id: "shoulder_L", label: "Left shoulder", part: "shoulder", side: "L", angle: 150.4, t: 1650, projected: false }], limited: [] },
  partial: null, hands: "tracked", highlight: "The largest observed range was 132° for left arm lift.", position: "",
};
const SPINE = {
  date: "2026-12-05T10:00:00Z",
  summary: {
    regions: [{ id: "upper_back", status: "watch", angles: { kyphosis_deg: 48.2 }, confidence: 0.9 }],
    quality: { ok: true, issues: [] },
    back_profile: [[0, 0], [1, 15], [2, 30], [3, 45], [2, 60], [1, 80], [0, 100]],
    side_bend: { left_deg: 31, right_deg: 22, difference_deg: 9 },
    trunk_rotation_deg: 6,
    conditions: [
      { id: "scoliosis", level: "possible", angle_deg: 14, pattern: "c_curve",
        curves: [{ apex: "mid_back", direction: "right", angle_deg: 14, apex_index: 3, end_segments: [1, 4] }], evidence: ["Shoulders uneven by 2 cm"] },
      { id: "kyphosis", level: "low", angle_deg: 38 },
    ],
  },
};

beforeEach(() => {
  mem.clear();
  store.login("user@cuelab.demo", "demo1234", true);
});

test("a general body check is saved, named and flagged for review", () => {
  const r = store.saveResult("body-result", GENERAL);
  assert.ok(r);
  assert.equal(r.title, "General body check");
  assert.equal(r.level, "watch");
  assert.deepEqual(store.findings(r), [{ text: "Left shoulder · about 150°", level: "watch" }]);
  assert.equal(store.levelFor("body", { ...GENERAL, review: { areas: [], limited: [] } }), "ok");
});

test("demo results are still not saved", () => {
  assert.equal(store.saveResult("body-result", { ...GENERAL, demo: true }), null);
});

test("updateResult adds the coach, explanations and History id to a saved report", () => {
  const r = store.saveResult("scan-result", SPINE);
  store.updateResult(r.id, (p) => ({ ...p, historyId: 7, explanations: { upper_back: "Your upper back rounds more than typical." } }));
  const saved = store.report(r.id);
  assert.equal(saved.payload.historyId, 7);
  assert.equal(saved.payload.explanations.upper_back, "Your upper back rounds more than typical.");
  assert.equal(store.updateResult("missing", (p) => p), null);
});

test("a general report shows angle ranges, areas and the replay note, in general wording", () => {
  const r = store.saveResult("body-result", GENERAL);
  assert.equal(reportType(r), "general");
  const html = renderReport(r);
  assert.match(html, /free movement/);
  assert.match(html, /Moments worth a look/);
  assert.match(html, /angle-table/);
  assert.match(html, /Hand tracking: on/);
  assert.match(html, /never stores/);
  assert.doesNotMatch(html, /Athlete/);
});

test("a spine report shows curves, evidence, side bends, rotation, the curve diagram and 3D", () => {
  const r = store.saveResult("scan-result", SPINE);
  store.updateResult(r.id, (p) => ({ ...p, historyId: 3 }));
  const html = renderReport(store.report(r.id));
  assert.match(html, /Scoliosis/);
  assert.match(html, /C-curve/);
  assert.match(html, /bulging to your right in the mid back/);
  assert.match(html, /Shoulders uneven by 2 cm/);
  assert.match(html, /Side bend left<\/small><b>31°/);
  assert.match(html, /Left\/right difference<\/small><b>9°/);
  assert.match(html, /Trunk rotation<\/small><b>6°, right side higher/);
  assert.match(html, /class="apex"/);
  assert.match(html, /data-explain="upper_back"/);
  assert.match(html, /data-show="spine"/);
  assert.match(html, /data-personal/);
  assert.match(html, /\/history\/\?session=3/);
});

test("a guided report keeps the coach's outlook, exercises and bones", () => {
  const r = store.saveResult("body-result", {
    mode: "badminton", date: "2026-12-05T10:00:00Z", stats: { drills: 2, reps: 9 },
    flags: [{ rule: "r1", title: "Elbow drops below shoulder", level: "check", side: "R", value: 12.3, unit: "°", count: 4, outOf: 6 }],
    bones: [{ bone: "humerus_R", level: "check", label: "Elbow drops below shoulder" }],
  });
  store.updateResult(r.id, (p) => ({ ...p, coach: { headline: "Lift the elbow", source: "claude", red_flag: false, refer_text: "",
    outlook: { keep: ["Shoulder ache"], fix: ["Stronger smash"], caveat: "Estimates only." },
    exercises: [{ name: "Band external rotation", dose: "3 × 12", why: "Fits the pattern", steps: ["Hold the band"] }], bones: [] } }));
  const html = renderReport(store.report(r.id));
  assert.equal(store.report(r.id).title, "Badminton check");
  assert.match(html, /4 of 6 reps/);
  assert.match(html, /Band external rotation/);
  assert.match(html, /Stronger smash/);
  assert.match(html, /data-show="skeleton"/);
  assert.match(html, /Coach · Claude/);
});

test("report text is escaped", () => {
  const r = store.saveResult("body-result", { ...GENERAL, highlight: "<img src=x onerror=alert(1)>" });
  assert.doesNotMatch(renderReport(r), /<img src=x/);
});
