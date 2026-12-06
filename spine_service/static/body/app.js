// CueLab body check: start screen -> live session (capture.js) or demo (demo.js) -> results.
// Rule flags come from rules.js on this device. Only flags and answers go to /coach; no video, no landmarks.
import { MODES, PAIN_REGIONS, boneName } from "./contract.js";
import {
  SYMMETRY_METRICS, allowedExercises, boneHighlights, evaluateSession, fatigueFlag, loadTables, mergeFlags, readMetric,
  symmetryFlags,
} from "./rules.js";
import { mountPainMap } from "./painmap.js";
import { mountBones2D } from "./bones2d.js";
import { demoSession } from "./demo.js";
import { areaSummary, demoMovement, movementHighlight, movementTable, positionHighlight } from "./movement.js";
import { reviewPoses } from "./motion-clip.js";
import { makeShareCard, saveHistory, summarize } from "./share.js";
import { api, mountPicker } from "/history/profiles.js";
import { levelLabel, sideWord } from "../app/wording.js";
import { mountSave } from "../app/save-button.js";
import { bodyPayload } from "../app/report-data.js";

import { mountUpload } from "./upload.js";
import { coverageText } from "./upload-session.js";

const $ = (id) => document.getElementById(id);
// The general check is timed by default: hold still in view for 5 seconds, record 4 seconds, then the skeleton replay.
// /body/?preview=free keeps the old untimed free-movement check.
const motionTest = new URLSearchParams(location.search).get("preview") !== "free";
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const MODE_INFO = {
  badminton: { what: "Lunges: knee and ankle control", bones: "Knees, ankles" },
  tennis: { what: "Shadow serves: back arch and shoulder", bones: "Lower back, shoulder" },
  basketball: { what: "Jump and land", bones: "Knees, shins" },
  running: { what: "Jog on the spot: stride length and how quickly you step", bones: "Shins, knees" },
  swimming: { what: "Overhead reach, left against right", bones: "Shoulders" },
  pickleball: { what: "Lunges and one-leg balance", bones: "Knees, hips" },
  posture: { what: "Standing posture, side and front", bones: "Neck, shoulders, hips" },
  kids: { what: "Standing posture for ages 6 to 17, with a parent", bones: "Neck, shoulders, knees" },
};
const FLAG_KEYS = ["rule", "level", "side", "bones", "metric", "value", "threshold", "count", "outOf", "unit", "title", "cue",
  "evidence", "outlook", "confidence", "band", "extrapolated", "fromRep"];
const QUESTIONS = ["Why does this bone take the load?", "What in my sport causes this?", "How long until it improves?"];

const S = {
  tables: null, mode: "general", pain: [], session: null, flags: [], coach: null, prev: null,
  viewer: null, viewerKind: null, bone: null, replayStop: null, busy: false, savedId: null,
};
const limitedUpload = () => !!S.session?.coverage?.limited;
const summary = () => ({ ...summarize(S.mode, S.flags), coverage: S.session?.coverage });
let picker = null; // "Save results to" profile (history is kept by the local service)
// Demo results are not the person's own, so they are never saved or sent with their history.
const profileId = () => (S.session?.demo ? null : picker?.profile()?.id ?? null);
window.cuelabBody = S; // read-only handle for checking a run from devtools

// ---------- start screen ----------
let painMap = null;

function age() {
  const n = parseInt($("age").value, 10);
  return Number.isFinite(n) && n >= 3 && n <= 120 ? n : null;
}
function hours() {
  const n = parseFloat($("hours").value);
  return Number.isFinite(n) && n >= 0 && n <= 60 ? n : null;
}
function measurement(id) {
  const input = $(id);
  return input.validity.valid && Number.isFinite(input.valueAsNumber) ? input.valueAsNumber : null;
}
const simple = () => $("simple").checked;
const minor = () => S.mode === "kids" || (age() !== null && age() < 18);
const ctx = () => ({ mode: S.mode, age: age(), simple: simple(), tables: S.tables });

function buildModes() {
  const box = $("modes");
  $("general").onclick = () => {
    S.mode = "general";
    refreshGo();
  };
  $("guided").onclick = () => {
    S.mode = box.querySelector('[aria-checked="true"]')?.dataset.mode ?? null;
    refreshGo();
  };
  box.innerHTML = Object.entries(MODES).map(([id, m]) => `
    <button class="mode" role="radio" aria-checked="false" data-mode="${id}">
      <strong>${esc(m.label)}</strong>
      <span class="what">${esc(MODE_INFO[id].what)}</span>
      <span class="bones">${esc(MODE_INFO[id].bones)}</span>
    </button>`).join("");
  box.addEventListener("click", (e) => {
    const b = e.target.closest(".mode");
    if (!b) return;
    S.mode = b.dataset.mode;
    for (const x of box.querySelectorAll(".mode")) x.setAttribute("aria-checked", String(x === b));
    if (S.mode === "kids") $("simple").checked = true;
    refreshGo();
  });
}

function buildSafety() {
  const ex = S.tables.exercises;
  const row = (prefix, key, label) => `<label><input type="checkbox" id="${prefix}_${key}" data-key="${key}">${esc(label)}</label>`;
  $("redFlags").innerHTML = Object.entries(ex.red_flags).map(([k, v]) => row("rf", k, v)).join("");
  $("conditions").innerHTML = Object.entries(ex.conditions).map(([k, v]) => row("cd", k, v)).join("");
}

function safety() {
  const read = (box) => Object.fromEntries([...$(box).querySelectorAll("input")].map((i) => [i.dataset.key, i.checked]));
  return { red_flags: read("redFlags"), conditions: read("conditions") };
}

function renderPainList() {
  $("painList").textContent = S.pain.length ? `Marked: ${S.pain.map((p) => PAIN_REGIONS[p].label).join(", ")}.` : "Nothing marked.";
}

function refreshGo() {
  const general = S.mode === "general";
  $("start").classList.toggle("general", general);
  $("general").setAttribute("aria-pressed", String(general));
  $("guided").setAttribute("aria-pressed", String(!general));
  const kid = minor();
  $("consentRow").hidden = !kid;
  let msg = "", ok = true;
  if (!S.tables) { ok = false; msg = "Loading…"; }
  else if (!S.mode) { ok = false; msg = "Choose what to check first."; }
  else if (!$("age").validity.valid) { ok = false; msg = "Check your age in years."; }
  else if (S.mode === "kids" && (age() === null || age() < 6 || age() > 17)) { ok = false; msg = "Kids posture is for ages 6 to 17. Enter the child's age."; }
  else if (kid && !$("consent").checked) { ok = false; msg = "A parent or guardian needs to tick the box above."; }
  else if (!$("height").validity.valid) { ok = false; msg = "Enter a height from 40 to 260 cm or leave it blank."; }
  else if (!$("weight").validity.valid) { ok = false; msg = "Enter a weight of at least 0.1 kg or leave it blank."; }
  else {
    const drills = MODES[S.mode]?.drills.length;
    const task = general ? "Keep the joints you want to track in view."
      : `${drills === 1 ? "One drill" : `${drills} drills`}, about ${drills} minute${drills > 1 ? "s" : ""}.`;
    // Match the initial framing of a 170 cm person standing 2.5 m away.
    const distance = Math.max(1.5, Math.min(3.5, 2.5 * (measurement("height") ?? 170) / 170));
    msg = `${task} Start about ${distance.toFixed(1)} m from the laptop.`;
  }
  $("startLive").disabled = !ok;
  $("startLive").textContent = general && motionTest ? "Check camera framing" : "Start with camera";
  $("startDemo").disabled = !ok;
  // Video upload checks badminton lunges. The general view (guided checks are hidden on the website) offers it too.
  $("startUpload").hidden = !(general || S.mode === "badminton");
  $("startUpload").disabled = !ok;
  note(msg, false);
}

function note(msg, bad) {
  $("goNote").textContent = msg;
  $("goNote").classList.toggle("bad", !!bad);
}

function show(screen) {
  for (const id of ["start", "live", "upload", "results", "movementResults"]) $(id).hidden = id !== screen;
  window.scrollTo(0, 0);
}

// ---------- session start ----------
async function startDemo() {
  S.session = S.mode === "general" ? demoMovement(motionTest) : demoSession(S.mode);
  await showResults();
}

async function startLive() {
  if (S.busy) return;
  S.busy = true;
  $("start").inert = true;
  let capture;
  try {
    capture = await import("./capture.js");
  } catch {
    note("The live camera engine isn't installed yet. Try the demo for now.", true);
    S.busy = false;
    return;
  } finally {
    $("start").inert = false;
  }
  show("live");
  try {
    const session = await capture.runLive({ mode: S.mode, ctx: ctx(), ui: liveUI(), motionTest });
    if (!session) { show("start"); return; } // cancelled
    S.session = session;
    await showResults();
  } catch (err) {
    show("start");
    note(err?.message || String(err), true);
  } finally {
    S.busy = false;
  }
}

function liveUI() {
  const ids = ["video", "overlay", "guide", "count", "cue", "liveTitle", "liveMeta", "liveInstruction", "repNum", "repOf",
    "symMeter", "symFill", "fatigueNote", "liveAngles", "liveNext", "mute", "liveCancel", "framingMode","handStatus"];
  return Object.fromEntries(ids.map((id) => [id, $(id)]));
}

// ---------- results ----------
function computeFlags() {
  const c = ctx();
  const rule = S.session.blocks.flatMap((b) => evaluateSession(b.reps, c));
  const extra = S.session.blocks.flatMap((b) => [...symmetryFlags(b.symmetry, c, b.drill), fatigueFlag(b.fatigue, b.drill, c)]);
  S.flags = mergeFlags(rule, extra);
}

async function showResults() {
  S.saveKey = null; // a new result: Save keeps a new report
  if (S.mode === "general") {
    S.flags = [];
    const { demo, ranges, partial } = S.session;
    $("partialCapture").hidden = !partial;
    if (partial) {
      $("framingNote").textContent = `Tracking was limited at ${(partial.t/1000).toFixed(1)} s. ${partial.issue}. The replay and analysis may miss part of the movement.`;
    }
    $("movementMeta").textContent = resultMeta("General body check");
    $("movementDemo").hidden = !demo;
    $("movementReferral").hidden = demo || !Object.values(safety().red_flags).some(Boolean);
    $("movementRanges").innerHTML = movementTable(ranges, true);
    $("areaNotes").innerHTML = areaSummary(S.session.review);
    $("movementInsight").textContent = movementHighlight(ranges);
    $("positionInsight").textContent = positionHighlight(S.session.positions);
    show("movementResults");
    if (motionTest) {
      $("projectedRanges").innerHTML = movementTable(S.session.projected, true);
      S.replayStop = reviewPoses(S.session);
    }
    mountBodySave($("movementSave"), $("movementSaveStatus"), () => bodyPayload({
      mode: "general", demo: !!demo, answers: savedAnswers(), ranges,
      notes: [$("movementInsight").textContent, $("positionInsight").textContent,
        ...$("areaNotes").innerText.split("\n")].map((t) => t.trim()).filter(Boolean),
    }));
    return;
  }
  show("results");
  computeFlags();
  const now = summary();
  S.prev = S.session.demo ? null : saveHistory(now);
  renderHead();
  renderStats();
  renderFlags();
  renderOutlook(null);
  $("exList").innerHTML = `<p class="muted">Asking the coach…</p>`;
  $("refer").hidden = true;
  await ensureViewer();
  S.viewer.setHighlights(boneHighlights(S.flags));
  await setupPoses();
  renderReplay();
  const top = S.flags.find((f) => f.bones.length);
  selectBone(top ? top.bones[0] : null, { focus: false }); // open on the whole body; tapping a bone zooms in
  S.savedId = null;
  $("savedNote").textContent = "";
  await refreshCoach();
  await saveSession();
  mountBodySave($("saveReport"), $("saveStatus"), () => bodyPayload({
    mode: S.mode, flags: S.flags.map(cleanFlag), stats: statValues(), coach: S.coach, exercises: savedExercises(),
    answers: savedAnswers(), coverage: S.session.coverage ?? null, demo: !!S.session.demo,
  }));
}

async function saveSession() {
  const pid = profileId();
  if (!pid) return;
  const body = {
    profile_id: pid, mode: S.mode, flags: S.flags.slice(0, 30).map(cleanFlag),
    answers: { age: age(), pain: S.pain, safety: safety(), training_hours: hours(), simple: simple(), lang: $("lang").value },
    stats: { reps: S.session.blocks.reduce((n, b) => n + b.reps.length, 0), drills: S.session.blocks.length,
      ...Object.fromEntries(Object.entries(S.session.coverage ?? {}).filter(([, v]) => Number.isFinite(v))) },
    coach: S.coach,
  };
  try {
    S.savedId = (await api("/sessions/body", { method: "POST", body })).session_id;
    $("savedNote").replaceChildren(`Saved to ${picker.profile().name}'s history. `,
      Object.assign(document.createElement("a"), { href: "/app/reports.html", textContent: "View history" }));
  } catch (err) {
    $("savedNote").textContent = `Not saved to history: ${err.message}`;
  }
}

function resultMeta(label, ...stats) {
  const date = new Date().toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  const details = [label, date, ...stats];
  if (!S.session.demo) {
    const height = measurement("height");
    const weight = measurement("weight");
    if (height !== null) details.push(`Height ${height} cm`);
    if (weight !== null) details.push(`Weight ${weight} kg`);
  }
  return details.join(" · ");
}

function renderHead() {
  const reps = S.session.blocks.reduce((n, b) => n + b.reps.length, 0);
  const what = !S.session.coverage && S.session.blocks.every((b) => b.reps.length < 3) ? "posture holds" : "repetitions";
  $("resMeta").textContent = resultMeta(MODES[S.mode].label, `${reps} ${what} checked`);
  $("resHeadline").textContent = limitedUpload() ? "Limited assessment — more clear lunges needed" : S.flags.length ? S.flags[0].title : "No findings";
  $("uploadCoverage").hidden = !S.session.coverage;
  $("uploadCoverage").textContent = coverageText(S.session.coverage);
  $("demoBadge").hidden = !S.session.demo;
  $("simple2").checked = simple();
}

function symmetryScore() {
  // A gap inside webcam error (under 6°, or 0.05 for ratios) counts as even, as in the symmetry flags.
  const gaps = S.session.blocks.flatMap((b) => Object.entries(b.symmetry ?? {})
    .filter(([base]) => (SYMMETRY_METRICS[b.drill] ?? []).includes(base)).map(([base, s]) => {
    const minGap = ["overstride", "wrist_height"].includes(base) ? 0.05 : 6;
    return Math.abs((s.L ?? 0) - (s.R ?? 0)) < minGap ? 0 : Math.min(100, s.diffPct ?? 0);
  }));
  if (!gaps.length) return null;
  return Math.max(0, Math.round(100 - gaps.reduce((a, v) => a + v, 0) / gaps.length));
}

/** Rep where the top rule flag was furthest past its limit. */
function worstRep(flag) {
  const rule = flag && S.tables.rules.rules.find((r) => r.id === flag.rule);
  if (!rule) return null;
  const block = S.session.blocks.find((b) => b.drill === rule.drill);
  let best = null;
  for (const rep of block?.reps ?? []) {
    const ev = rep.events?.[rule.event];
    if (!ev || rep.quality?.ok === false) continue;
    const hit = readMetric(rule, ev.metrics, rep.side).find((x) => (x.side ?? null) === (flag.side ?? null));
    if (!hit) continue;
    const score = rule.op === ">" ? hit.value : -hit.value;
    if (!best || score > best.score) best = { rep, value: hit.value, score, event: rule.event, unit: rule.unit ?? "" };
  }
  return best;
}

function fmt(v, unit = "") {
  const n = Math.abs(v) < 2 ? Math.round(v * 100) / 100 : Math.round(v);
  if (!unit) return String(n);
  return /^[°%]/.test(unit) ? `${n}${unit}` : `${n} ${unit}`;
}

/** The session's headline numbers as { value, label }: shown in the stat boxes and saved with the report. */
function statValues() {
  const reps = S.session.blocks.reduce((n, b) => n + b.reps.length, 0);
  const holdsOnly = !S.session.coverage && S.session.blocks.every((b) => b.reps.length < 3);
  const sym = S.session.coverage?.measured_sides < 2 ? null : symmetryScore();
  const fat = S.flags.find((f) => f.rule.startsWith("fatigue."));
  const canFatigue = S.session.coverage ? S.session.coverage.fatigue_samples >= 6 : S.session.blocks.some((b) => b.reps.length >= 6);
  const ruleFlag = S.flags.find((f) => !f.rule.startsWith("fatigue.") && !f.rule.startsWith("symmetry."));
  const worst = worstRep(ruleFlag);
  const side = (s) => (s === "L" ? "left" : s === "R" ? "right" : "");
  return [
    { value: String(reps), label: holdsOnly ? "posture holds checked" : "repetitions checked" },
    sym === null ? null : { value: `${sym}/100`, label: "left–right balance" },
    !canFatigue ? null : { value: fat ? (Number.isFinite(fat.fromRep) ? `From no. ${fat.fromRep}` : "Slipping") : "Steady",
      label: fat ? "form slipped as you tired" : "form stayed steady" },
    worst && !holdsOnly ? { value: `No. ${worst.rep.index}`,
      label: `weakest ${[side(worst.rep.side), "repetition"].filter(Boolean).join(" ")} · ${fmt(worst.value, worst.unit)}` } : null,
  ].filter(Boolean);
}

function renderStats() {
  $("stats").innerHTML = statValues().map((s) => `<div class="stat"><b>${esc(s.value)}</b><span>${esc(s.label)}</span></div>`).join("");
}

// ---------- Save to My reports ----------
/** Start-screen answers in plain words, for the saved report. */
function savedAnswers() {
  const ticked = (answers, labels) => Object.entries(answers).filter(([, on]) => on).map(([k]) => labels?.[k] ?? k);
  const s = safety(), ex = S.tables.exercises;
  return {
    age: age(), training_hours_per_week: hours(), pain: S.pain.map((id) => PAIN_REGIONS[id]?.label ?? id),
    warning_signs: ticked(s.red_flags, ex.red_flags), conditions: ticked(s.conditions, ex.conditions),
  };
}

function savedExercises() {
  const byId = Object.fromEntries(S.tables.exercises.exercises.map((e) => [e.id, e]));
  return (S.coach?.exercises ?? []).filter((p) => byId[p.id]).map((p) => ({ name: byId[p.id].name, why: p.why }));
}

function mountBodySave(button, status, payload) {
  S.saveKey ??= `body-${Date.now()}`;
  mountSave(button, status, { type: "body-result", key: S.saveKey, payload });
}

function flagNumbers(f) {
  if (f.rule.startsWith("fatigue.")) return `${Math.round(f.value)}% worse from the first repetitions to the last (noted from ${f.threshold}%)`;
  if (f.rule.startsWith("symmetry.")) return `${Math.round(f.value)}% difference between left and right (noted from ${f.threshold}%)`;
  return `${fmt(f.value, f.unit)} (typical limit ${fmt(f.threshold, f.unit)})`;
}

function flagNotes(f) {
  const out = [];
  if (f.confidence === "low") out.push("The camera can only estimate this angle roughly, so treat it as a hint.");
  if (f.band) out.push(`Compared with the typical range for ages ${f.band}${f.extrapolated ? " (estimated from nearby ages)" : ""}.`);
  if (f.rule.startsWith("fatigue.") && Number.isFinite(f.fromRep)) out.push(`It started around repetition ${f.fromRep}.`);
  return out;
}

function renderFlags() {
  const box = $("flags");
  if (!S.flags.length && limitedUpload()) {
    box.textContent = "Not enough clear movement to assess. Try a clearer, longer set.";
    return;
  }
  if (!S.flags.length) {
    box.innerHTML = `<div class="allgood"><h3>${simple() ? "Great moving!" : "No findings"}</h3>
      <p>${simple() ? "Nothing to fix today. Keep playing lots of different games." : "No movement went past its typical limit again and again. Keep building your training gradually."}</p></div>`;
    return;
  }
  box.innerHTML = S.flags.map((f, i) => {
    const level = levelLabel(f.level);
    const sideTxt = sideWord(f.side) ? ` · ${sideWord(f.side)}` : "";
    const reps = f.outOf > 1 ? ` · in ${f.count} of ${f.outOf} repetitions` : "";
    const ev = f.evidence?.length ? `<button class="linkbtn" data-ev="${i}">Why? ${f.evidence.length} source${f.evidence.length > 1 ? "s" : ""}</button>` : "";
    return `<article class="flag ${f.level}">
      <header><h3>${esc(f.title)}</h3><span class="lvl">${level}</span></header>
      <p class="nums">${esc(flagNumbers(f))}${reps}${sideTxt}</p>
      ${f.cue ? `<p class="cue ${f.level}">${esc(f.cue)}</p>` : ""}
      ${flagNotes(f).map((n) => `<p class="note muted">${esc(n)}</p>`).join("")}
      <div class="row">${f.bones.map((b) => `<button class="bonechip" data-bone="${b}">${esc(boneName(b))}</button>`).join("")}${ev}</div>
    </article>`;
  }).join("");
}

function openEvidence(f) {
  const ev = S.tables.evidence;
  $("evTitle").textContent = `Why this matters: ${f.title}`;
  $("evBody").innerHTML = f.evidence.filter((id) => ev[id]).map((id) => `
    <div class="ev">
      <strong>${esc(ev[id].title)}</strong>
      <p>${esc(ev[id].finding)}</p>
      <p class="strength">Strength of evidence: ${esc(ev[id].strength)}${ev[id].url ? ` · <a href="${esc(ev[id].url)}" target="_blank" rel="noopener noreferrer">Open source</a>` : ""}</p>
    </div>`).join("") || "<p>No sources listed.</p>";
  $("evidenceDlg").showModal();
}

// ---------- viewer ----------
async function ensureViewer() {
  if (S.viewer) return;
  const el = $("viewer");
  try {
    if (new URLSearchParams(location.search).has("2d")) throw new Error("2D requested");
    const mod = await import("./skeleton3d.js");
    S.viewer = mod.mountSkeleton(el, { model: "models/skeleton.glb" });
    S.viewerKind = (await S.viewer.ready)?.source ?? "3d";
  } catch {
    try { S.viewer?.dispose?.(); } catch { /* ignore */ }
    el.innerHTML = "";
    S.viewer = mountBones2D(el);
    S.viewerKind = "2d";
  }
  S.viewer.onBoneClick((id) => selectBone(id));
  const twoD = S.viewerKind === "2d";
  $("viewBtns").classList.toggle("off", twoD);
  $("scaleBtns").classList.toggle("off", twoD);
  $("viewerSource").textContent = twoD ? "· 2D bone map" : S.viewerKind === "procedural" ? "· simplified 3D skeleton" : "· 3D bones";
}

async function setupPoses() {
  const top = S.flags.find((f) => !f.rule.startsWith("fatigue.") && !f.rule.startsWith("symmetry."));
  const worst = worstRep(top);
  const metrics = worst ? { ...worst.rep.peak, ...worst.rep.events[worst.event].metrics }
    : { ...(S.session.blocks[0]?.reps[0]?.peak ?? {}) };
  // A live lunge may only measure the front leg; give the back leg a typical shape so it reads as a lunge.
  const rep = worst?.rep;
  if (rep?.drill === "lunge" && (rep.side === "L" || rep.side === "R")) {
    const back = rep.side === "L" ? "R" : "L";
    metrics[`hip_flex_${back}`] ??= -12;
    metrics[`knee_flex_${back}`] ??= 88;
  }
  try {
    const pose = await import("./skeleton-pose.js");
    const now = pose.poseFromMetrics(metrics);
    S.viewer.setPoses({ now, fixed: pose.correctedPose(now, S.flags) });
    S.viewer.setMorph(0);
  } catch { /* 2D map or no pose module: the slider still switches the outlook */ }
  $("morph").value = 0;
}

function selectBone(id, { focus = true } = {}) {
  S.bone = id;
  if (id && focus) S.viewer?.focus(id);
  renderBoneCard();
}

function renderBoneCard() {
  const card = $("boneCard");
  const id = S.bone;
  if (!id) { card.hidden = true; return; }
  const flags = S.flags.filter((f) => f.bones.includes(id));
  const coachNote = S.coach?.bones?.find((b) => b.bone === id);
  card.hidden = false;
  card.innerHTML = `
    <h3>${esc(boneName(id))}</h3>
    ${coachNote ? `<p class="why">${esc(coachNote.why)}</p>` : ""}
    ${flags.length ? `<ul>${flags.map((f) => `<li>${esc(f.title)} <span class="muted">(${levelLabel(f.level).toLowerCase()})</span></li>`).join("")}</ul>`
      : `<p class="muted">None of this session's findings involve this bone.</p>`}
    <div class="chips">${QUESTIONS.map((q) => `<button type="button" class="chip">${esc(q)}</button>`).join("")}</div>
    <form class="ask"><input name="q" maxlength="500" placeholder="Ask the coach about this bone" aria-label="Question about this bone">
      <button class="primary">Ask</button></form>
    <div class="answer" hidden></div>`;
  const form = card.querySelector("form");
  form.onsubmit = (e) => { e.preventDefault(); ask(form.q.value.trim()); };
  for (const c of card.querySelectorAll(".chip")) c.onclick = () => { form.q.value = c.textContent; ask(c.textContent); };
}

async function ask(question) {
  if (!question) return;
  if (limitedUpload()) {
    const answer = $("boneCard").querySelector(".answer");
    answer.hidden = false; answer.textContent = coverageText(S.session.coverage);
    return;
  }
  const box = $("boneCard").querySelector(".answer");
  box.hidden = false;
  box.classList.add("loading");
  box.textContent = "Thinking…";
  const body = { question, bone: S.bone, mode: S.mode, age: age(), simple: simple(), lang: $("lang").value, flags: S.flags.map(cleanFlag),
    profile_id: profileId(), session_id: S.savedId };
  let answer;
  try {
    const r = await fetch("/coach/ask", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error(String(r.status));
    answer = (await r.json()).answer;
  } catch {
    const flagged = S.flags.filter((f) => !S.bone || f.bones.includes(S.bone));
    answer = `The coach isn't reachable right now. Findings from this session: ${flagged.map((f) => `${f.title} (in ${f.count} of ${f.outOf} repetitions)`).join("; ") || "none"}. For pain or an injury, please ask a physiotherapist.`;
  }
  box.classList.remove("loading");
  box.textContent = answer;
}

// ---------- coach ----------
function cleanFlag(f) {
  const out = {};
  for (const k of FLAG_KEYS) if (f[k] !== undefined && f[k] !== null) out[k] = f[k];
  out.side = f.side === "L" || f.side === "R" ? f.side : null;
  out.title = String(out.title ?? "").slice(0, 120);
  if (out.cue) out.cue = String(out.cue).slice(0, 120);
  out.value = Number.isFinite(f.value) ? f.value : 0;
  out.threshold = Number.isFinite(f.threshold) ? f.threshold : 0;
  if (out.fromRep !== undefined && !Number.isInteger(out.fromRep)) delete out.fromRep;
  return out;
}

async function refreshCoach() {
  if (limitedUpload()) {
    S.coach = localCoach();
    S.coach.headline = "Limited assessment — more clear lunges needed";
    renderCoach();
    return;
  }
  const body = {
    mode: S.mode, age: age(), simple: simple(), lang: $("lang").value, flags: S.flags.slice(0, 30).map(cleanFlag),
    pain: S.pain, safety: safety(), training_hours: hours(), profile_id: profileId(),
  };
  try {
    const r = await fetch("/coach", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error(String(r.status));
    S.coach = await r.json();
  } catch {
    S.coach = localCoach();
  }
  renderCoach();
}

/** Same idea as the server's template: used when the page has no server (static hosting, wrong port). */
function localCoach() {
  const t = S.tables, kids = minor(), simpleWords = simple() || kids;
  const red = Object.values(safety().red_flags).some(Boolean);
  const keys = [...new Set(S.flags.map((f) => f.outlook).filter((k) => k && t.outlook.items[k]))].slice(0, 2);
  const picks = red ? [] : allowedExercises(S.flags, safety(), t, { kids }).slice(0, 4)
    .map((e) => ({ id: e.id, why: "Targets the findings above." }));
  return {
    headline: S.flags.length ? S.flags[0].title : "No findings in this session.",
    bones: [], exercises: picks, red_flag: red, source: "offline",
    refer_text: red ? "You answered yes to a warning sign. Please see a doctor or physiotherapist before doing new exercises." : "",
    outlook: {
      keep: keys.flatMap((k) => t.outlook.items[k].keep).slice(0, 4),
      fix: keys.flatMap((k) => t.outlook.items[k].fix).slice(0, 4),
      caveat: t.outlook[simpleWords ? "caveat_simple" : "caveat"],
    },
  };
}

function renderCoach() {
  const c = S.coach;
  if (!c) return;
  $("resHeadline").textContent = c.headline || $("resHeadline").textContent;
  const badge = $("srcBadge");
  badge.textContent = c.source === "claude" ? "Coach: Claude" : "Coach: offline";
  badge.classList.toggle("offline", c.source !== "claude");
  badge.title = c.source === "claude" ? `Written by ${c.model ?? "Claude"} from this session's findings only` : "Written from CueLab's own guidance (Claude not connected)";
  renderOutlook(c.outlook);
  renderExercises(c);
  renderBoneCard();
}

function renderOutlook(o) {
  const list = (items) => (items?.length ? items.map((x) => `<li>${esc(x)}</li>`).join("") : `<li class="muted">Nothing to add.</li>`);
  $("outKeep").querySelector("ul").innerHTML = o ? list(o.keep) : `<li class="muted">Loading…</li>`;
  $("outFix").querySelector("ul").innerHTML = o ? list(o.fix) : `<li class="muted">Loading…</li>`;
  $("caveat").textContent = o?.caveat ?? "";
  syncMorph();
}

function renderExercises(c) {
  const refer = $("refer");
  refer.hidden = !c.refer_text;
  refer.className = c.red_flag ? "refer" : "painnote";
  refer.textContent = c.refer_text || "";
  const byId = Object.fromEntries(S.tables.exercises.exercises.map((e) => [e.id, e]));
  const ev = S.tables.evidence;
  const picks = (c.exercises ?? []).filter((p) => byId[p.id]);
  if (c.red_flag) { $("exList").innerHTML = ""; return; }
  if (!picks.length) {
    $("exList").innerHTML = `<p class="muted">${S.flags.length ? "No exercises fit your safety answers. A physiotherapist can suggest some." : (limitedUpload() ? "More usable repetitions are needed before suggesting corrective exercises." : "No corrective exercises needed. Keep mixing your training.")}</p>`;
    return;
  }
  const words = simple() || minor();
  $("exList").innerHTML = picks.map((p) => {
    const e = byId[p.id];
    // Numbered links, the study title on hover: the ids are internal codes, not words for people.
    const sources = e.evidence.filter((id) => ev[id]).map((id, i) => ev[id].url
      ? `<a href="${esc(ev[id].url)}" title="${esc(ev[id].title)}" target="_blank" rel="noopener noreferrer">source ${i + 1}</a>`
      : `<span title="${esc(ev[id].title)}">source ${i + 1}</span>`).join(", ");
    return `<article class="ex">
      <h3>${esc(words ? e.simple : e.name)}</h3>
      <span class="dose">${esc(e.dose)}</span>
      <p class="why">${esc(p.why)}</p>
      <ol>${e.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>
      <p class="cam">${esc(e.camera_check)}${sources ? ` · Based on: ${sources}` : ""}</p>
    </article>`;
  }).join("");
}

function syncMorph() {
  const t = Number($("morph").value) / 100;
  S.viewer?.setMorph?.(t);
  $("outKeep").classList.toggle("dim", t > 0.5);
  $("outFix").classList.toggle("dim", t <= 0.5);
  $("outKeep").classList.toggle("lit", t <= 0.5);
  $("outFix").classList.toggle("lit", t > 0.5);
}

// ---------- replay (live sessions only) ----------
function renderReplay() {
  S.replayStop?.();
  S.replayStop = null;
  const r = S.session.replay;
  $("replayBox").hidden = !r;
  if (!r) return;
  const player = r.play($("replayCanvas"));
  S.replayStop = () => player?.stop?.();
  $("replayNote").textContent = r.note ?? "";
}

// ---------- share, print, data ----------
async function share() {
  const btn = $("shareBtn");
  btn.disabled = true;
  try {
    const snapshot = await S.viewer?.snapshot?.({ view: "front", width: 520, height: 1000 }).catch(() => null);
    const byId = Object.fromEntries(S.tables.exercises.exercises.map((e) => [e.id, e]));
    const exercises = (S.coach?.exercises ?? []).filter((p) => byId[p.id]).map((p) => ({ name: byId[p.id].name }));
    const blob = await makeShareCard({ now: summary(), prev: S.prev, snapshot, exercises, demo: !!S.session.demo });
    const url = URL.createObjectURL(blob);
    const img = Object.assign(document.createElement("img"), { src: url, alt: "Share card with today's results" });
    $("shareImgWrap").replaceChildren(img);
    const name = `cuelab-${S.mode}-${new Date().toLocaleDateString("en-CA")}.png`;
    Object.assign($("shareDownload"), { href: url, download: name });
    const file = new File([blob], name, { type: "image/png" });
    const canShare = !!navigator.canShare?.({ files: [file] });
    $("shareNative").hidden = !canShare;
    $("shareNative").onclick = () => navigator.share({ files: [file], title: "My CueLab check" }).catch(() => {});
    $("shareDlg").showModal();
  } finally {
    btn.disabled = false;
  }
}

function downloadData() {
  const data = {
    app: "CueLab body check", date: new Date().toISOString(), mode: S.mode, demo: !!S.session.demo,
    note: "Joint angles and findings only. No video or images.",
    coverage: S.session.coverage,
    flags: S.flags.map(cleanFlag),
    blocks: S.session.blocks.map((b) => ({ drill: b.drill, symmetry: b.symmetry, fatigue: b.fatigue,
      reps: b.reps.map((r) => ({ index: r.index, side: r.side, events: r.events, quality: r.quality })) })),
    coach: S.coach,
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: `cuelab-${S.mode}.json` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function again() {
  S.replayStop?.();
  S.replayStop = null;
  S.session?.replay?.close?.();
  S.session = null;
  S.coach = null;
  leaveUpload();
  show("start");
  refreshGo();
}

// Upload always analyses badminton lunges; remember the check the person came from and go back to it.
let modeBeforeUpload = null;
function leaveUpload() {
  if (modeBeforeUpload) S.mode = modeBeforeUpload;
  modeBeforeUpload = null;
}

// ---------- wiring ----------
function wire() {
  const upload = mountUpload({
    ui: Object.fromEntries(["video", "overlay", "file", "start", "pause", "reset", "back", "status"].map(k => [k, $("upload" + k[0].toUpperCase() + k.slice(1))])),
    context: ctx,
    back: () => { leaveUpload(); show("start"); refreshGo(); },
    complete: async session => {
      S.session = session;
      try { await showResults(); }
      catch (err) { $("savedNote").textContent = `Result display failed: ${err.message}`; }
    },
  });
  $("startUpload").onclick = () => {
    if (S.mode !== "badminton") { modeBeforeUpload = S.mode; S.mode = "badminton"; }
    upload.reset(); show("upload");
  };
  window.addEventListener("pagehide", () => { if (S.session?.coverage) { S.replayStop?.(); S.session.replay?.close?.(); } });

  for (const id of ["age", "height", "weight", "consent"]) $(id).addEventListener("input", refreshGo);
  $("simple").addEventListener("change", refreshGo);
  $("startDemo").onclick = () => startDemo();
  $("startLive").onclick = () => startLive();
  $("retryFraming").onclick = () => { again(); $("startLive").click(); };
  $("flags").addEventListener("click", (e) => {
    const bone = e.target.closest("[data-bone]")?.dataset.bone;
    if (bone) { selectBone(bone); $("viewer").scrollIntoView({ block: "nearest", behavior: "smooth" }); return; }
    const ev = e.target.closest("[data-ev]")?.dataset.ev;
    if (ev !== undefined) openEvidence(S.flags[Number(ev)]);
  });
  $("simple2").addEventListener("change", async () => {
    $("simple").checked = $("simple2").checked;
    computeFlags();
    renderHead();
    renderStats();
    renderFlags();
    S.viewer.setHighlights(boneHighlights(S.flags));
    await refreshCoach();
  });
  $("morph").addEventListener("input", syncMorph);
  $("viewBtns").addEventListener("click", (e) => {
    const b = e.target.closest("[data-view]");
    if (!b) return;
    for (const x of $("viewBtns").children) x.setAttribute("aria-pressed", String(x === b));
    S.viewer?.setView(b.dataset.view);
  });
  $("scaleBtns").addEventListener("click", (e) => {
    const b = e.target.closest("[data-scale]");
    if (!b) return;
    for (const x of $("scaleBtns").children) x.setAttribute("aria-pressed", String(x === b));
    S.viewer?.setScale(Number(b.dataset.scale));
  });
  $("replayClose").onclick = () => { S.replayStop?.(); $("replayBox").hidden = true; };
  $("shareBtn").onclick = () => share();
  $("printBtn").onclick = $("movementPrint").onclick = () => window.print();
  $("jsonBtn").onclick = () => downloadData();
  $("againBtn").onclick = $("movementAgain").onclick = again;
}

async function init() {
  $("motionTest").hidden = $("testMode").hidden = !motionTest;
  $("motionModel").hidden = $("trackingTitle").hidden = !motionTest;
  buildModes();
  painMap = mountPainMap($("painmap"), { onChange: (ids) => { S.pain = ids; renderPainList(); } });
  wire();
  refreshGo();
  try {
    S.tables = await loadTables("data");
  } catch {
    note("Could not load the rule tables. Start the server: python -m spine_service.app", true);
    return;
  }
  buildSafety();
  refreshGo();
  mountPicker($("profilePicker"), {
    onChange: (p) => { // fill the age from the profile when it is blank
      if (p?.birth_year && !$("age").value) { $("age").value = new Date().getFullYear() - p.birth_year; refreshGo(); }
    },
  }).then((x) => { picker = x; }).catch(() => {});
  // ?demo=<mode> opens a demo result straight away (rehearsal and judging).
  const demo = new URLSearchParams(location.search).get("demo");
  if (demo === "general" || Object.hasOwn(MODES, demo)) {
    S.mode = demo;
    $("modes").querySelector(`[data-mode="${demo}"]`)?.setAttribute("aria-checked", "true");
    if (demo === "kids") { $("age").value = 10; $("consent").checked = true; $("simple").checked = true; }
    await startDemo();
  }
}

init();
