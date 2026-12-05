// Mock accounts and data for the demo. Everything lives in this browser's localStorage:
// no video, no landmarks, only the derived result summaries the scan pages already produce.

const K = { session: "cuelab.session", reports: "cuelab.reports", appts: "cuelab.appointments", seeded: "cuelab.seeded.v1" };

export const USERS = [
  { id: "u1", email: "user@cuelab.demo", password: "demo1234", role: "user", name: "Aisyah Rahman", short: "AR" },
  { id: "d1", email: "doctor@cuelab.demo", password: "demo1234", role: "doctor", name: "Dr. Lim Wei Jie", short: "LW",
    title: "Physiotherapist & chiropractor", clinic: "KL Spine & Sports Clinic" },
];

/** Clinicians a user can book. Only d1 has a login in this demo. */
export const DOCTORS = [
  USERS[1],
  { id: "d2", name: "Dr. Nurul Huda", short: "NH", title: "Sports medicine physician", clinic: "Bangsar Sports Medicine" },
  { id: "d3", name: "Dr. Arjun Pillai", short: "AP", title: "Orthopaedic surgeon (spine)", clinic: "Penang Ortho Centre" },
];

export const CARE_TYPES = { checkup: "Check-up", chiro: "Chiropractic care", physio: "Physiotherapy" };

const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const uid = () => Math.random().toString(36).slice(2, 10);

// ---------- Session ----------
export function login(email, password, consent) {
  const u = USERS.find((x) => x.email.toLowerCase() === String(email).trim().toLowerCase() && x.password === password);
  if (!u) return null;
  seed();
  write(K.session, { id: u.id, consent: !!consent, section: null, at: Date.now() });
  return u;
}
export function logout() { localStorage.removeItem(K.session); }
export function session() { return read(K.session, null); }
export function me() { const s = session(); return s ? USERS.find((u) => u.id === s.id) || null : null; }
export function setSection(section) { const s = session(); if (s) write(K.session, { ...s, section }); }

/** Redirects to login when nobody is signed in (or the wrong role). Returns the user. */
export function requireUser(role) {
  const u = me();
  if (!u) { location.replace("/app/"); return null; }
  if (role && u.role !== role) { location.replace(u.role === "doctor" ? "/app/doctor.html" : "/app/home.html"); return null; }
  return u;
}

// ---------- Reports ----------
export function reports(userId) { return read(K.reports, []).filter((r) => !userId || r.userId === userId).sort((a, b) => b.date.localeCompare(a.date)); }
export function deleteReport(id) {
  write(K.reports, read(K.reports, []).filter((r) => r.id !== id));
  write(K.appts, read(K.appts, []).map((a) => ({ ...a, reports: a.reports.filter((x) => x !== id) })));
}
export function report(id) { return read(K.reports, []).find((r) => r.id === id) || null; }

/**
 * Called by /body/ and /scan/ when a result is ready. Saves it only when the signed-in user
 * ticked the consent box at login. Returns the saved report or null.
 */
export function saveResult(type, payload) {
  const s = session(); const u = me();
  if (!s?.consent || !u || u.role !== "user" || !payload || payload.error || payload.demo) return null;
  const kind = type === "body-result" ? "body" : "spine";
  const r = { id: uid(), userId: u.id, kind, date: new Date().toISOString(), title: titleFor(kind, payload), level: levelFor(kind, payload), payload };
  write(K.reports, [r, ...read(K.reports, [])].slice(0, 60));
  return r;
}

/**
 * Adds what arrives after the result screen opens (the coach's answer, an AI explanation, the History
 * session id) to a saved report. `update(payload)` returns the new payload. Returns the report or null.
 */
export function updateResult(id, update) {
  let out = null;
  const all = read(K.reports, []).map((r) => {
    if (r.id !== id) return r;
    const payload = update({ ...(r.payload || {}) });
    out = { ...r, payload, title: titleFor(r.kind, payload), level: levelFor(r.kind, payload) };
    return out;
  });
  if (out) write(K.reports, all);
  return out;
}

const MODE_NAMES = { general: "General body", badminton: "Badminton", tennis: "Tennis", basketball: "Basketball", running: "Running", swimming: "Swimming (dryland)", pickleball: "Pickleball", posture: "Everyday posture", kids: "Kids posture" };
export function titleFor(kind, p) {
  if (kind === "spine") return "Spine posture scan";
  const m = String(p.mode || "");
  return `${MODE_NAMES[m] || (m ? m[0].toUpperCase() + m.slice(1).replace(/[-_]/g, " ") : "Movement")} check`;
}
export function levelFor(kind, p) {
  // A general check has no rules or flags: its highlighted moments are worth a look, not a warning.
  if (kind === "body" && p.mode === "general") return p.review?.areas?.length ? "watch" : "ok";
  const levels = kind === "body"
    ? (p.flags || []).map((f) => f.level)
    : [...(p.summary?.regions || []).map((r) => r.status), ...(p.summary?.conditions || []).map((c) => ({ likely: "check", possible: "watch" }[c.level]))];
  return levels.includes("check") ? "check" : levels.includes("watch") ? "watch" : "ok";
}

/** Short lines describing a saved report, for cards and the doctor's view. */
export function findings(r) {
  const p = r.payload || {};
  if (r.kind === "body" && p.mode === "general") {
    return (p.review?.areas || []).map((a) => ({
      text: `${a.label}${a.projected ? " · elbow above shoulder" : a.angle != null ? ` · about ${Math.round(a.angle)}°` : ""}`, level: "watch",
    }));
  }
  if (r.kind === "body") return (p.flags || []).filter((f) => f.level !== "info").map((f) => ({ text: f.title + (f.side ? ` (${f.side})` : ""), level: f.level }));
  const s = p.summary || {};
  const out = (s.conditions || []).filter((c) => c.level === "likely" || c.level === "possible")
    .map((c) => ({ text: `${c.id.replace(/_/g, " ")}${c.angle_deg != null ? ` · ${c.angle_deg.toFixed(0)}°` : ""}`, level: c.level === "likely" ? "check" : "watch" }));
  for (const g of s.regions || []) if (g.status === "watch" || g.status === "check") out.push({ text: g.id.replace(/_/g, " "), level: g.status });
  if (!out.length && s.note) out.push({ text: s.note, level: r.level });
  return out;
}
// ---------- Appointments ----------
export function appointments(filter = {}) {
  return read(K.appts, []).filter((a) => (!filter.userId || a.userId === filter.userId) && (!filter.doctorId || a.doctorId === filter.doctorId))
    .sort((a, b) => (a.when || "").localeCompare(b.when || ""));
}
export function requestAppointment({ userId, doctorId, type, when, note }) {
  const a = { id: uid(), userId, doctorId, type, when, note: note || "", status: "pending", reports: [], created: new Date().toISOString() };
  write(K.appts, [...read(K.appts, []), a]);
  return a;
}
function patch(id, fn) { write(K.appts, read(K.appts, []).map((a) => (a.id === id ? fn({ ...a }) : a))); }
export function setStatus(id, status) { patch(id, (a) => ({ ...a, status })); }
export function shareReport(apptId, reportId) {
  patch(apptId, (a) => (a.status !== "accepted" || a.reports.includes(reportId) ? a : { ...a, reports: [...a.reports, reportId] }));
}

// ---------- Demo seed: a couple of past results so the lists are not empty ----------
function seed() {
  if (localStorage.getItem(K.seeded)) return;
  const day = (n) => new Date(Date.now() - n * 864e5).toISOString();
  write(K.reports, [
    { id: "s1", userId: "u1", kind: "spine", date: day(6), title: "Spine posture scan", level: "watch", sample: true,
      payload: { summary: { regions: [{ id: "shoulders", status: "watch" }, { id: "upper_back", status: "normal" }], conditions: [{ id: "forward_head", level: "possible", angle_deg: 14 }] } } },
    { id: "s2", userId: "u1", kind: "body", date: day(2), title: "Badminton check", level: "check", sample: true,
      payload: { mode: "badminton", flags: [{ title: "Elbow drops below shoulder at contact", level: "check", side: "right" }, { title: "Landing knee caves in", level: "watch", side: "left" }] } },
  ]);
  write(K.appts, [
    { id: "a1", userId: "u1", doctorId: "d1", type: "checkup", when: day(-3).slice(0, 10) + "T10:00", note: "Lower back stiffness after long sitting.", status: "pending", reports: [], created: day(1) },
  ]);
  localStorage.setItem(K.seeded, "1");
}

export const fmtDate = (iso) => new Date(iso).toLocaleDateString("en-MY", { day: "numeric", month: "short", year: "numeric" });
export const fmtWhen = (iso) => iso ? new Date(iso).toLocaleString("en-MY", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "Time to be set";
export const levelPill = (l) => ({ ok: ["ok", "Looks good"], watch: ["warn", "Watch"], check: ["bad", "Check"] }[l] || ["plain", "Saved"]);
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
