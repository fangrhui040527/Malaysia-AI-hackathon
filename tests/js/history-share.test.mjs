// Run: node --test tests/js/history-share.test.mjs
// A doctor sees a report only when the person sent it, or while the person shares their report history with
// that doctor (past and new reports alike). Stopping ends history access at once; sent reports stay.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k), clear: () => mem.clear(),
};
const store = await import("../../spine_service/static/app/store.js");

const PAYLOAD = { summary: { step: "summary", quality: { ok: true, issues: [] }, regions: [], conditions: [], bones: {} } };
let appt;

beforeEach(() => {
  mem.clear();
  store.login("user@cuelab.demo", "demo1234", true); // seeds s1, s2 (u1) and a pending request a1 to d1
  appt = store.appointments({ userId: "u1", doctorId: "d1" })[0];
});

const visible = (doctorId) => store.doctorReports(doctorId).map((x) => `${x.r.id}:${x.how}`).sort();

test("before anything is shared, the doctor sees nothing", () => {
  assert.deepEqual(visible("d1"), []);
});

test("history can be shared only after the doctor accepted an appointment", () => {
  assert.equal(store.shareHistory("u1", "d1"), null);
  assert.equal(store.historyShare("u1", "d1"), null);
  store.setStatus(appt.id, "accepted");
  const share = store.shareHistory("u1", "d1");
  assert.equal(share.userId, "u1");
  assert.ok(share.since);
  assert.equal(store.shareHistory("u1", "d1").since, share.since); // agreeing twice keeps the first date
});

test("while shared, the doctor sees every report, including ones saved later", () => {
  store.setStatus(appt.id, "accepted");
  store.shareHistory("u1", "d1");
  assert.deepEqual(visible("d1"), ["s1:history", "s2:history"]);
  const later = store.saveResult("spine-result", PAYLOAD, "later-scan");
  assert.equal(store.doctorAccess("d1", later), "history");
  assert.equal(visible("d1").length, 3);
});

test("stopping ends history access at once, but reports sent one by one stay", () => {
  store.setStatus(appt.id, "accepted");
  store.shareReport(appt.id, "s2");
  store.shareHistory("u1", "d1");
  assert.deepEqual(visible("d1"), ["s1:history", "s2:sent"]);
  store.stopSharingHistory("u1", "d1");
  assert.equal(store.historyShare("u1", "d1"), null);
  assert.deepEqual(visible("d1"), ["s2:sent"]);
  assert.equal(store.doctorAccess("d1", store.report("s1")), null);
});

test("other doctors see nothing", () => {
  store.setStatus(appt.id, "accepted");
  store.shareHistory("u1", "d1");
  for (const d of store.DOCTORS.filter((x) => x.id !== "d1")) {
    assert.deepEqual(visible(d.id), []);
    assert.equal(store.doctorAccess(d.id, store.report("s1")), null);
  }
});

test("no access to unknown reports", () => {
  assert.equal(store.doctorAccess("d1", null), null);
});
