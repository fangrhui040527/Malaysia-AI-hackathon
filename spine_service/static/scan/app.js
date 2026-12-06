// Guided seven-step scan: MediaPipe Pose (browser) checks the pose and crops the person,
// the local spine service (/ws/infer) measures, /summary combines the scan.
import {
  HOLD_MS, MIN_OK_FRAMES, REGION_NAMES, REST_MS, STEPS, STUCK_MS,
  Steadiness, analyzePose, cropBox, evaluateStep, statusCopy,
} from "./protocol.js";
import { FIGURES } from "./figures.js";
import { conditionView } from "./conditions.js";
import { addExplanation } from "./explanation.js";
import { curveDiagram, EXAGGERATE } from "./curve-diagram.js";
import { api, mountPicker } from "/history/profiles.js";
import { CONDITION_TITLES, DISCLAIMER, levelLabel, similarityWords } from "../app/wording.js";
import { mountSave } from "../app/save-button.js";
import { spinePayload } from "../app/report-data.js";

import { mountUpload } from "../body/upload.js";
import { analyzeScanUpload } from "./upload-video.js";

const MP_VERSION = "0.10.14";
const CDN = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}`;
const CDN_MODEL = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";
const VENDOR = new URL("./vendor", location.href).href; // filled by scripts/setup_scan_assets.py (offline venue)
const SEND_EVERY_MS = 66;        // ~15 frames/s to the spine model
const ANNOUNCE_MS = 2800;
const STEP_DONE_MS = 1300;
const LOST_POSE_MS = 1200;       // grace before a hold resets
const SERVER_TROUBLE_MS = 5000;  // extra hold time allowed while waiting for good model frames
const HINT_REPEAT_MS = 6000;
const RING = 326.7;
const CONNECTIONS = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28]];
const METRIC_NAMES = {
  forward_deg: "forward lean", kyphosis_deg: "upper curve", lordosis_deg: "lower curve",
  lateral_deg: "side bend", tilt_deg: "forward or backward tilt", obliquity_deg: "side-to-side tilt",
  height_diff_deg: "height difference",
};

const $ = (id) => document.getElementById(id);
const video = $("video");
const overlay = $("overlay");
const octx = overlay.getContext("2d");
const crop = document.createElement("canvas");
const cctx = crop.getContext("2d");

let tracker = null, ws = null, health = null, picker = null;
let lm = null, analysis = { present: false }, lastVideoTime = -1;
let inflight = false, inflightSince = 0, lastSend = 0, pending = null;
let uploadResume = null;
const steady = new Steadiness();
const S = {
  phase: "intro", step: 0, rep: 0, holdMs: 0, notOkMs: 0, repOk: 0, phaseStart: 0, lastT: 0,
  force: false, session: "", frames: [], skipped: new Set(), muted: false,
  hint: { text: "", at: 0 }, serverIssue: null, uiKey: "",
};
// Read-only handle for monitoring a test run from devtools/automation (phase, step, rep, frames).
window.cuelabScan = S;

// ---------- setup ----------
function loadLine(id, text, cls = "") {
  let row = document.querySelector(`[data-load="${id}"]`);
  if (!row) { row = document.createElement("div"); row.dataset.load = id; $("loadStatus").append(row); }
  row.textContent = text; row.className = cls;
}

async function loadTracker() {
  let base = CDN, model = CDN_MODEL;
  try {
    const r = await fetch(`${VENDOR}/vision_bundle.mjs`, { method: "HEAD" });
    if (r.ok) { base = VENDOR; model = `${VENDOR}/pose_landmarker_lite.task`; }
  } catch { /* use CDN */ }
  const vision = await import(`${base}/vision_bundle.mjs`);
  const fileset = await vision.FilesetResolver.forVisionTasks(`${base}/wasm`);
  const opts = (delegate) => ({ baseOptions: { modelAssetPath: model, delegate }, runningMode: "VIDEO", numPoses: 1 });
  try { return await vision.PoseLandmarker.createFromOptions(fileset, opts("GPU")); }
  catch { return await vision.PoseLandmarker.createFromOptions(fileset, opts("CPU")); }
}

function connect() {
  return new Promise((resolve, reject) => {
    const sock = new WebSocket(location.origin.replace(/^http/, "ws") + "/ws/infer");
    sock.onopen = () => { ws = sock; resolve(); };
    sock.onerror = () => reject(new Error("cannot reach the spine service"));
    sock.onmessage = onReply;
    sock.onclose = () => {
      inflight = false;
      if (ws === sock) ws = null;
      if (S.phase !== "intro" && S.phase !== "results") setTimeout(() => connect().catch(() => {}), 2000);
    };
  });
}

async function init() {
  buildProgress();
  loadLine("tracker", "Loading pose tracker…");
  loadLine("service", "Connecting to the local spine model…");
  const trackerJob = loadTracker()
    .then((t) => { tracker = t; loadLine("tracker", "✓ Pose tracker ready", "ok"); })
    .catch(() => loadLine("tracker", "✗ Pose tracker failed to load. Check internet, or run scripts/setup_scan_assets.py for offline use.", "bad"));
  const serviceJob = fetch("/health").then((r) => r.json()).then((h) => { health = h; return connect(); })
    .then(() => loadLine("service", `✓ Spine model ready (${health.providers?.includes("CUDAExecutionProvider") ? "GPU" : "CPU"})`, "ok"))
    .catch(() => loadLine("service", "✗ Spine service not running. Start it: python -m spine_service.app", "bad"));
  await Promise.all([trackerJob, serviceJob]);
  picker = await mountPicker($("profilePicker")).catch(() => null);
  $("start").disabled = !(tracker && ws);
}

async function startCamera() {
  if (video.srcObject || video.src) return;
  // Rehearsal/test input: /scan/?source=<video or image URL> replaces the webcam.
  const source = new URLSearchParams(location.search).get("source");
  if (source && /\.(mp4|webm|mov)$/i.test(source)) {
    Object.assign(video, { src: source, loop: true, muted: true });
    await video.play();
    return;
  }
  if (source) {
    const img = new Image();
    img.src = source;
    await img.decode();
    const c = Object.assign(document.createElement("canvas"), { width: img.naturalWidth, height: img.naturalHeight });
    const ctx = c.getContext("2d");
    setInterval(() => ctx.drawImage(img, 0, 0), 66);
    ctx.drawImage(img, 0, 0);
    video.srcObject = c.captureStream(15);
    await video.play();
    return;
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" }, audio: false,
  });
  video.srcObject = stream;
  await video.play();
}

// ---------- scan flow ----------
function begin(t = performance.now()) {
  S.session = "scan-" + Date.now();
  S.savedId = null; // stops any own-3D-spine progress checks from the previous scan
  $("personal").hidden = true;
  S.frames = []; S.skipped = new Set(); S.step = 0;
  $("results").hidden = true; $("intro").hidden = true;
  startStep(t);
}

function startStep(t) {
  const step = STEPS[S.step];
  S.rep = 0; S.force = false; S.serverIssue = null;
  $("kicker").textContent = `Step ${S.step + 1} of ${STEPS.length}`;
  $("title").textContent = step.title;
  $("figure").innerHTML = FIGURES[step.figure];
  $("instruction").textContent = step.instruction;
  $("splashKicker").textContent = `Step ${S.step + 1} of ${STEPS.length}`;
  $("splashTitle").textContent = step.title;
  buildProgress();
  setPhase("announce", t);
  say(step.say);
}

function setPhase(phase, t) {
  S.phase = phase; S.phaseStart = t; S.notOkMs = 0;
  if (phase === "hold" || phase === "walk") { S.holdMs = 0; S.repOk = 0; }
  if (phase === "position") S.hint = { text: "", at: t };
  $("splash").hidden = phase !== "announce";
  $("help").hidden = true;
}

function repDone(t) {
  beep();
  S.rep += 1; S.force = false; S.serverIssue = null;
  if (S.rep < STEPS[S.step].repeats) { setPhase("rest", t); say("Relax."); }
  else setPhase("stepdone", t);
}

function skipStep(t) {
  S.skipped.add(S.step);
  setPhase("stepdone", t);
}

function nextStep(t) {
  if (S.step + 1 < STEPS.length) { S.step += 1; startStep(t); }
  else finish();
}

function tick(t) {
  const dt = Math.min(100, t - (S.lastT || t));
  S.lastT = t;
  if (["intro", "summary", "results"].includes(S.phase)) return;
  const step = STEPS[S.step];
  const ev = evaluateStep(step, analysis, steady.isStill(t));
  const posed = ev.ok || S.force;
  const since = t - S.phaseStart;

  switch (S.phase) {
    case "announce":
      if (since > ANNOUNCE_MS) setPhase("position", t);
      break;
    case "position":
      if (posed) setPhase(step.timedMs ? "walk" : "hold", t);
      else {
        $("help").hidden = since < STUCK_MS;
        // Speak the current hint for people who can't read the screen from where they stand.
        const wait = ev.message === S.hint.text ? HINT_REPEAT_MS : 2500;
        if (ev.message && t - S.hint.at > wait) { say(ev.message); S.hint = { text: ev.message, at: t }; }
      }
      break;
    case "hold":
      // Measure only while the pose checks pass: frames from the lost-pose grace period
      // (mid-turn, head turned) are wrong-view data and would skew the summary.
      if (posed) { sendFrame(t); S.holdMs += dt; S.notOkMs = 0; }
      else if ((S.notOkMs += dt) > LOST_POSE_MS) { setPhase("position", t); break; }
      if (S.holdMs >= HOLD_MS && S.repOk >= MIN_OK_FRAMES) repDone(t);
      else if (S.holdMs >= HOLD_MS + SERVER_TROUBLE_MS) {
        S.serverIssue = "We can't see your spine clearly. Try better light or a more fitted top.";
        say(S.serverIssue);
        setPhase("position", t);
      }
      break;
    case "walk":
      sendFrame(t);
      S.holdMs = since;
      if ((since >= step.timedMs && S.repOk >= MIN_OK_FRAMES) || since >= step.timedMs + 4000) repDone(t);
      break;
    case "rest":
      if (since > REST_MS) { setPhase("position", t); say("And again. Hold still."); }
      break;
    case "stepdone":
      if (since > STEP_DONE_MS) nextStep(t);
      break;
  }
  render(ev, t);
}

// ---------- spine model I/O ----------
function sendFrame(t) {
  if (inflight && t - inflightSince > 3000) inflight = false; // lost reply
  if (!ws || ws.readyState !== WebSocket.OPEN || inflight || t - lastSend < SEND_EVERY_MS || !lm) return;
  const box = cropBox(lm, video.videoWidth, video.videoHeight);
  if (!box) return;
  const scale = Math.min(1, 512 / box.h);
  crop.width = Math.max(2, Math.round(box.w * scale));
  crop.height = Math.max(2, Math.round(box.h * scale));
  cctx.drawImage(video, box.x, box.y, box.w, box.h, 0, 0, crop.width, crop.height); // unmirrored
  inflight = true; inflightSince = t; lastSend = t;
  pending = { step: S.step, rep: S.rep, phase: S.phase };
  ws.send(JSON.stringify({
    session_id: S.session, step: STEPS[S.step].id, timestamp_ms: Date.now(),
    image_b64: crop.toDataURL("image/jpeg", 0.85).split(",")[1],
  }));
}

function onReply(event) {
  inflight = false;
  let data;
  try { data = JSON.parse(event.data); } catch { return; }
  if (data.error || !pending) return;
  S.frames.push(data);
  if (pending.step === S.step && pending.rep === S.rep && pending.phase === S.phase && data.quality?.ok) S.repOk += 1;
}

async function finish() {
  S.phase = "summary";
  $("banner").textContent = "Putting your results together…";
  $("banner").className = "banner ok";
  buildProgress();
  say("All done. Great job.");
  try {
    const res = await fetch("/summary", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(S.frames),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "summary failed");
    showResults(data);
  } catch (err) {
    showResults(null, err.message);
  }
}

// ---------- rendering ----------
function buildProgress() {
  const ol = $("progress");
  ol.replaceChildren(...STEPS.map((s, i) => {
    const li = document.createElement("li");
    li.textContent = s.short;
    if (S.skipped.has(i)) li.className = "skipped";
    else if (S.phase === "intro") li.className = "";
    else if (i < S.step || S.phase === "summary" || S.phase === "results") li.className = "done";
    else if (i === S.step) li.className = "now";
    if (i === S.step && S.phase !== "intro") li.setAttribute("aria-current", "step");
    return li;
  }));
}

function render(ev, t) {
  const step = STEPS[S.step];
  let text = "", cls = "warn", progress = 0;
  switch (S.phase) {
    case "position":
      text = S.serverIssue && t - S.phaseStart < 4000 ? S.serverIssue : ev.message || "";
      cls = S.serverIssue && t - S.phaseStart < 4000 ? "bad" : "warn";
      break;
    case "hold": {
      progress = Math.min(1, S.holdMs / HOLD_MS);
      const left = Math.ceil((HOLD_MS - S.holdMs) / 1000);
      text = S.holdMs >= HOLD_MS ? "Almost… keep holding" : `Hold still… ${left}`;
      cls = "ok";
      break;
    }
    case "walk": {
      progress = Math.min(1, S.holdMs / step.timedMs);
      const left = Math.max(0, Math.ceil((step.timedMs - S.holdMs) / 1000));
      text = left > 0 ? `Walk slowly… ${left}` : "Back to your spot";
      cls = "ok";
      break;
    }
    case "rest": text = "Relax for a second…"; cls = "ok"; progress = 1; break;
    case "stepdone": text = S.skipped.has(S.step) ? "Skipped" : "Great!"; cls = "ok"; progress = 1; break;
  }
  $("ringFg").style.strokeDashoffset = String(RING * (1 - progress));
  document.querySelector(".camera").classList.toggle("ok", ev.ok || ["hold", "walk", "stepdone"].includes(S.phase));

  const key = [S.phase, text, cls, S.rep, ev.checklist.map((c) => +c.ok).join("")].join("|");
  if (key === S.uiKey) return;
  S.uiKey = key;
  const banner = $("banner");
  banner.textContent = S.phase === "announce" ? "" : text;
  banner.className = "banner " + cls;
  $("checks").replaceChildren(...ev.checklist.map((c) => {
    const li = document.createElement("li");
    li.textContent = c.label;
    li.className = c.ok ? "ok" : "";
    return li;
  }));
  const reps = step.repeats;
  $("reps").replaceChildren(...Array.from({ length: reps }, (_, i) => {
    const dot = document.createElement("i");
    dot.className = i < S.rep ? "done" : i === S.rep ? "now" : "";
    return dot;
  }));
  $("holdLabel").textContent = reps > 1 ? `Hold ${Math.min(S.rep + 1, reps)} of ${reps}` : step.timedMs ? "One walk" : "";
}

function draw() {
  if (overlay.width !== video.videoWidth) { overlay.width = video.videoWidth; overlay.height = video.videoHeight; }
  octx.clearRect(0, 0, overlay.width, overlay.height);
  if (!lm) return;
  const ok = document.querySelector(".camera").classList.contains("ok");
  const color = ok ? "#60dfc2" : "#f7d079";
  const W = overlay.width, H = overlay.height;
  octx.lineWidth = Math.max(4, W / 220); octx.lineCap = "round"; octx.strokeStyle = color;
  for (const [a, b] of CONNECTIONS) {
    if ((lm[a].visibility ?? 1) < 0.4 || (lm[b].visibility ?? 1) < 0.4) continue;
    octx.beginPath(); octx.moveTo(lm[a].x * W, lm[a].y * H); octx.lineTo(lm[b].x * W, lm[b].y * H); octx.stroke();
  }
  octx.fillStyle = color;
  for (const i of [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) {
    if ((lm[i].visibility ?? 1) < 0.4) continue;
    octx.beginPath(); octx.arc(lm[i].x * W, lm[i].y * H, octx.lineWidth * 1.2, 0, Math.PI * 2); octx.fill();
  }
}

function showResults(summary, error) {
  S.phase = "results";
  buildProgress();
  $("banner").textContent = "";
  showConditions(summary);
  const cards = $("regionCards");
  cards.replaceChildren();
  if (summary) {
    for (const region of summary.regions) {
      const copy = statusCopy(region.status);
      const card = document.createElement("article");
      card.className = "region " + region.status;
      const values = Object.entries(region.angles)
        .map(([k, v]) => `${METRIC_NAMES[k] ?? k} ${v.toFixed(1)}°`).join(" · ");
      card.innerHTML = "<h3></h3><span class=chip></span><p></p><small></small>";
      card.querySelector("h3").textContent = REGION_NAMES[region.id] ?? region.id;
      card.querySelector(".chip").textContent = copy.label;
      card.querySelector("p").textContent = copy.line;
      card.querySelector("small").textContent = values;
      addExplanation(card, region, summary.quality);
      cards.append(card);
    }
  }
  const notes = [DISCLAIMER];
  if (health && !health.thresholds_calibrated) notes.push("The typical ranges used here are starting values that have not yet been checked against clinical measurements.");
  if (summary?.quality.issues.includes("incomplete_scan") || S.skipped.size) notes.push("Some steps were skipped or unclear, so parts of this snapshot are missing.");
  if (error) notes.unshift(`We couldn't build a summary (${error}). Try the scan again.`);
  $("resultNote").textContent = notes.join(" ");
  $("results").hidden = false;
  S.lastSummary = summary;
  if (summary) try { localStorage.setItem("cuelab.lastSummary", JSON.stringify(summary)); } catch { /* private mode */ }
  showSpine(summary);
  saveToHistory(summary);
  const key = S.session || `scan-${summary?.timestamp_ms ?? Date.now()}`;
  mountSave($("saveReport"), $("saveStatus"), {
    type: "spine-result", key,
    payload: () => summary && spinePayload(summary, {
      explanations: readExplanations(), skippedSteps: [...S.skipped].map((i) => STEPS[i]?.title).filter(Boolean), scanId: key,
    }),
  });
}

// Explanations the person opened on the region cards, by region: saved with the report.
function readExplanations() {
  const out = {};
  for (const p of $("regionCards").querySelectorAll(".explanation")) {
    const text = p.textContent.trim();
    if (text && !text.endsWith("…")) out[p.id.replace(/^explanation-/, "")] = text;
  }
  return out;
}

// Saved only when a profile was picked on the start card; the service keeps it in SQLite + FAISS.
async function saveToHistory(summary) {
  const scanSession = S.session;
  const note = $("savedNote"), box = $("similar");
  note.textContent = ""; box.replaceChildren();
  const profile = picker?.profile();
  S.savedId = null;
  if (summary && picker && !profile) tellPersonal("Pick a profile on the start screen to save scans and make your own 3D spine.");
  if (!summary || !profile) return;
  try {
    const { session_id } = await api("/sessions/spine", { method: "POST", body: { profile_id: profile.id, summary } });
    if (S.session !== scanSession) return;
    S.savedId = session_id;
    offerPersonal(session_id, summary);
    note.replaceChildren(`Saved to ${profile.name}'s history. `,
      Object.assign(document.createElement("a"), { href: "/app/reports.html", textContent: "View history" }));
    const rows = await api(`/sessions/${session_id}/similar?scope=mine&k=3`);
    if (S.session !== scanSession || !rows.length) return;
    const list = document.createElement("ol");
    for (const r of rows) {
      const found = Object.entries(r.levels).filter(([, l]) => l === "possible" || l === "likely")
        .map(([c, l]) => `${CONDITION_TITLES[c] ?? c.replace(/_/g, " ")}: ${levelLabel(l).toLowerCase()}`);
      list.append(Object.assign(document.createElement("li"), {
        textContent: `${r.created_at.slice(0, 10)}: ${found.join("; ") || "no findings"} (${similarityWords(r.distance)} spine shape)`,
      }));
    }
    box.replaceChildren(Object.assign(document.createElement("h3"), { textContent: "Your most similar past scans" }), list);
  } catch (err) {
    if (S.session === scanSession) note.textContent = `Not saved to history: ${err.message}`;
  }
}

function showConditions(summary) {
  const box = $("conditionCards");
  box.replaceChildren();
  for (const c of summary?.conditions ?? []) {
    const v = conditionView(c);
    const card = document.createElement("article");
    card.className = "region condition " + v.tone;
    card.innerHTML = "<h3></h3><span class=chip></span><strong class=angle></strong><p></p><ul></ul><small></small>";
    card.querySelector("h3").textContent = v.title;
    card.querySelector(".chip").textContent = v.chip;
    card.querySelector(".angle").textContent = v.angle;
    card.querySelector("p").textContent = v.line;
    card.querySelector("ul").replaceChildren(...v.evidence.map((e) => Object.assign(document.createElement("li"), { textContent: e })));
    card.querySelector("small").textContent = v.footer;
    box.append(card);
  }
  $("conditions").hidden = !box.children.length;
  const svg = curveDiagram(summary);
  $("curveDiagram").hidden = !svg;
  // curveDiagram builds the markup from numbers and fixed strings only.
  $("curveSvg").innerHTML = svg ?? "";
  $("curveNote").textContent = `Your spine line from behind. Sideways offsets drawn ×${EXAGGERATE} so they are easy to see; `
    + "the angle is the measured estimate. Lines across the spine mark the most tilted sections of each curve.";
}

// three.js loads only when results appear, so the scan itself stays light.
let spineViewer = null, spineReady = null;
const OWN_CAPTION = "Drag to turn. Your own 3D spine, made by Hi3D from your scan's angles. A picture to explain your "
  + "results, not a measurement: Hi3D may smooth the curve.";

/** Standard spine (tinted and bendable), or with `modelUrl` this scan's own Hi3D spine shown as it is. */
async function showSpine(summary, modelUrl = null) {
  spineViewer?.dispose();
  $("poseToggle").hidden = true;
  $("poseToggle").parentElement.querySelector(".spine3d-tools")?.remove();
  const note = $("spine3dNote");
  note.textContent = "Loading 3D spine…";
  spineReady = (async () => {
    const { mountSpine, spineCaption, wirePoseToggle } = await import("./spine3d.js");
    spineViewer = mountSpine($("spine3d"), modelUrl ? null : summary, { modelUrl });
    const info = await spineViewer.ready;
    if (modelUrl) {
      note.textContent = OWN_CAPTION;
    } else {
      note.textContent = spineCaption(info);
      const curve = summary?.conditions?.find((c) => c.id === "scoliosis");
      wirePoseToggle($("poseToggle"), spineViewer, info, ["possible", "likely"].includes(curve?.level) ? "back" : "side");
    }
    return { viewer: spineViewer, info };
  })();
  try {
    await spineReady;
  } catch (err) {
    note.textContent = `3D spine unavailable: ${err.message}`;
  }
}

// ---------- this scan's own 3D spine, made by Hi3D (points are spent only after "Approve") ----------
function tellPersonal(text) {
  $("personal").hidden = false;
  $("personalText").textContent = text;
}

async function offerPersonal(sessionId, summary) {
  const yes = $("personalApprove"), no = $("personalDecline");
  yes.hidden = no.hidden = $("personalLink").hidden = $("modelSwitch").hidden = true;
  let status;
  try { status = await api(`/sessions/${sessionId}/personal-spine`); } catch { return; } // feature off in this service
  if (S.savedId !== sessionId) return;
  if (!status.hi3d_connected) { tellPersonal("Connect Hi3D on the start screen to make your own 3D spine from a scan."); return; }
  const ready = await spineReady?.catch(() => null);
  if (S.savedId !== sessionId) return;
  if (!ready?.info.poseable) { tellPersonal("Your own 3D spine needs posture angles from the scan; this scan has none."); return; }
  tellPersonal("Asking Hi3D for the price of your own 3D spine… (asking is free)");
  let quote;
  try {
    const images = ready.viewer.snapshots().map((url) => url.split(",")[1]);
    quote = await api(`/sessions/${sessionId}/personal-spine/quote`, { method: "POST", body: { images } });
  } catch (err) {
    tellPersonal(`Couldn't get a price from Hi3D: ${err.message}`);
    return;
  }
  if (S.savedId !== sessionId) return;
  if (!quote.can_submit) {
    tellPersonal(`Your own 3D spine costs ${quote.points} Hi3D points, but your account has ${quote.available_points}.`);
    return;
  }
  tellPersonal(`Make your own 3D spine from this scan: ${quote.points} Hi3D points (you have ${quote.available_points}). `
    + "It takes Hi3D a few minutes.");
  yes.textContent = `Approve ${quote.points} points`;
  yes.disabled = false;
  yes.hidden = no.hidden = false;
  no.onclick = () => { yes.hidden = no.hidden = true; tellPersonal("No own 3D spine for this scan. Nothing was charged."); };
  yes.onclick = async () => {
    yes.disabled = true;
    try {
      await api(`/sessions/${sessionId}/personal-spine/approve`, { method: "POST", body: { quote_id: quote.quote_id } });
    } catch (err) {
      yes.disabled = false;
      tellPersonal(`Hi3D didn't start: ${err.message}`);
      return;
    }
    yes.hidden = no.hidden = true;
    followPersonal(sessionId, summary);
  };
}

async function followPersonal(sessionId, summary) {
  for (;;) {
    let row = null;
    try { row = await api(`/sessions/${sessionId}/personal-spine`); } catch { /* service busy: try again */ }
    if (S.savedId !== sessionId) return; // a new scan started
    if (row?.status === "ready") break;
    if (row?.status === "failed") { tellPersonal(row.error || "Hi3D could not make your 3D spine."); return; }
    tellPersonal(`Hi3D is making your own 3D spine… ${row?.progress ?? 0}%. You can keep reading your results.`);
    await new Promise((resolve) => setTimeout(resolve, 5000));
  }
  const url = `/sessions/${sessionId}/personal-spine.glb`;
  tellPersonal("Your own 3D spine is ready. Switch between it and the standard spine above.");
  const link = $("personalLink"), row = await api(`/sessions/${sessionId}/personal-spine`).catch(() => ({}));
  if (row.model_page_url) { link.href = row.model_page_url; link.hidden = false; }
  const sw = $("modelSwitch");
  sw.hidden = false;
  for (const b of sw.querySelectorAll("button")) {
    b.onclick = () => {
      for (const x of sw.querySelectorAll("button")) x.setAttribute("aria-pressed", String(x === b));
      showSpine(summary, b.dataset.model === "own" ? url : null);
    };
  }
}

// ---------- voice & sound ----------
function say(text) {
  if (S.muted || !("speechSynthesis" in window) || !text) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.rate = 0.95;
  speechSynthesis.speak(u);
}

let audio = null;
function beep() {
  if (S.muted) return;
  audio ??= new AudioContext();
  const o = audio.createOscillator(), g = audio.createGain();
  o.frequency.value = 880; g.gain.setValueAtTime(0.15, audio.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.25);
  o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + 0.25);
}

// ---------- main loop & controls ----------
// Timer-driven (not requestAnimationFrame) so the scan keeps running when the window is not repainting.
let loopTimer = null;
function loop() {
  const t = performance.now();
  if (!tracker || video.readyState < 2 || video.currentTime === lastVideoTime) return;
  lastVideoTime = video.currentTime;
  lm = tracker.detectForVideo(video, t).landmarks?.[0] ?? null;
  analysis = analyzePose(lm, video.videoWidth / video.videoHeight);
  steady.push(t, analysis);
  tick(t);
  draw();
}

$("start").onclick = async () => {
  $("start").disabled = true;
  S.source = "live";
  try {
    await startCamera();
    audio ??= new AudioContext();
    begin();
    loopTimer ??= setInterval(loop, 33);
  } catch (err) {
    const msg = err?.name === "NotFoundError" ? "✗ No camera found. Plug in a webcam and try again."
      : err?.name === "NotAllowedError" ? "✗ Camera blocked. Allow camera access for this page and try again."
      : `✗ Could not start the camera (${err?.name || err}).`;
    loadLine("camera", msg, "bad");
    $("start").disabled = false;
  }
};
const upload = mountUpload({
  ui: Object.fromEntries(["video", "overlay", "file", "start", "pause", "reset", "back", "status"].map(k => [k, $("scanUpload" + k[0].toUpperCase() + k.slice(1))])),
  context: () => ({}),
  run: options => analyzeScanUpload({ ...options, loadTracker, previous: uploadResume }),
  describe: (p, t, duration) => `${(t / 1000).toFixed(1)} / ${duration.toFixed(1)} s · ${p.title} · ${p.rep} of ${p.repeats} holds complete. ${p.hint}`,
  back: () => {
    uploadResume = null; $("scanUploadMissing").hidden = true;
    $("uploadScreen").hidden = true; $("intro").hidden = false; S.phase = "intro";
  },
  complete: async result => {
    if (result.missing.length) {
      uploadResume = {
        session: result.session, frames: result.frames, missing: result.missing,
      };
      $("scanUploadMissing").hidden = false;
      $("scanUploadMissing").textContent = `Retake only these actions, in this order; complete the remaining holds: ${result.missing
        .map(item => `${item.title} (${item.completed}/${item.required} holds)`).join(", ")}. Choose another video with just those actions, then analyze again. Previously measured actions are kept in this tab only.`;
      return;
    }
    uploadResume = null; $("scanUploadMissing").hidden = true;
    S.source = "upload"; S.session = result.session; S.frames = result.frames;
    S.savedId = null; S.skipped = new Set(); S.step = STEPS.length - 1;
    $("personal").hidden = true; $("uploadScreen").hidden = true;
    await finish();
  },
});
$("chooseUpload").onclick = () => {
  clearInterval(loopTimer); loopTimer = null;
  video.srcObject?.getTracks().forEach(track => track.stop()); video.srcObject = null;
  video.pause(); video.removeAttribute("src"); video.load();
  S.phase = "upload"; S.savedId = null; pending = null; inflight = false;
  uploadResume = null; $("scanUploadMissing").hidden = true;
  upload.reset(); $("intro").hidden = true; $("uploadScreen").hidden = false;
};
$("again").onclick = () => {
  if (S.source !== "upload") { begin(); return; }
  uploadResume = null; $("scanUploadMissing").hidden = true;
  S.savedId = null; S.phase = "intro"; $("results").hidden = true; $("intro").hidden = false;
  buildProgress();
};
$("force").onclick = () => { S.force = true; };
$("skip").onclick = () => skipStep(performance.now());
$("mute").onclick = () => {
  S.muted = !S.muted;
  if (S.muted) speechSynthesis.cancel();
  $("mute").textContent = S.muted ? "Voice off" : "Voice on";
  $("mute").setAttribute("aria-pressed", String(S.muted));
};
$("download").onclick = () => {
  const lines = [...S.frames, ...(S.lastSummary ? [S.lastSummary] : [])].map((x) => JSON.stringify(x)).join("\n") + "\n";
  const url = URL.createObjectURL(new Blob([lines], { type: "application/x-ndjson" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: `${S.session}.jsonl` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
// ---------- Hi3D connection (the service holds the login; this page only shows it) ----------
async function hi3dPanel(note) {
  const box = $("hi3d"), text = $("hi3dText"), button = $("hi3dButton");
  let status;
  try { status = await (await fetch("/hi3d/status")).json(); } catch { return; } // older service: no Hi3D
  box.hidden = false;
  box.className = "hi3d " + (status.connected ? "ok" : note === "error" ? "bad" : "");
  text.textContent = status.connected ? "✓ Hi3D connected"
    : note === "error" ? "✗ Hi3D login did not complete. Try again." : "Hi3D not connected";
  button.textContent = status.connected ? "Disconnect" : "Connect Hi3D";
  button.onclick = async () => {
    if (!status.connected) { location.href = "/hi3d/connect"; return; }
    button.disabled = true;
    await fetch("/hi3d/disconnect", { method: "POST" }).catch(() => {});
    button.disabled = false;
    hi3dPanel();
  };
}
hi3dPanel(new URLSearchParams(location.search).get("hi3d"));

document.addEventListener("keydown", (e) => {
  if (!["position", "hold"].includes(S.phase)) return;
  if (e.code === "Space") { e.preventDefault(); S.force = true; }
  if (e.key === "s" || e.key === "S") skipStep(performance.now());
});

init();
