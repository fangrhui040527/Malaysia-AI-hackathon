// Live session for the main /body/ app: camera -> MediaPipe Pose -> Codex B's session engine, drill by drill.
// Frames stay in this tab: the recorder keeps a short in-memory ring for the worst-rep replay and is cleared after.
// app.js imports this module only when the user presses "Start with camera", so a missing engine fails softly.
import { addFlipButton, cameraConstraints, cameraError } from "./mobile.js";
import { analyzePose } from "../scan/protocol.js";
import { correctedLandmarks } from "./angles.js";
import { checkSetup, countdown, mountGuide } from "./camera.js";
import { DRILLS, LEVELS, MODES } from "./contract.js";
import { createRecorder, playReplay } from "./replay.js";
import { SYMMETRY_METRICS, evaluateEvent } from "./rules.js";
import { createSession } from "./session.js";
import { beep, say, setMuted } from "./voice.js";

const MP_CDN = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/";
const MP_MODEL = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";
const MP_VENDOR = new URL("../scan/vendor/", import.meta.url).href;

const TARGET = { lunge: 10, jump_land: 8, serve: 12, gait: 60, overhead_reach: 8, balance: 2, hold_side: 1, hold_front: 1 };
const LIMIT_MS = { gait: 30000, hold_side: 20000, hold_front: 20000 };
const DEFAULT_LIMIT_MS = 90000;
const NAMES = {
  lunge: "Lunges", jump_land: "Jump and land", serve: "Shadow serves", gait: "Jog on the spot",
  overhead_reach: "Overhead reach", balance: "One-leg balance", hold_side: "Stand side-on", hold_front: "Stand facing the camera",
};
const CONNECTIONS = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32], [27, 29], [28, 30]];
// Bone -> MediaPipe landmarks drawn in the level colour on the replay (odd index = the person's left).
const BONE_LANDMARKS = {
  skull: [0, 7, 8], femur_L: [23, 25], femur_R: [24, 26], patella_L: [25], patella_R: [26],
  tibia_L: [25, 27], tibia_R: [26, 28], fibula_L: [27], fibula_R: [28], foot_L: [27, 29, 31], foot_R: [28, 30, 32],
  humerus_L: [11, 13], humerus_R: [12, 14], radius_L: [13, 15], radius_R: [14, 16], ulna_L: [13, 15], ulna_R: [14, 16],
  hand_L: [15], hand_R: [16], scapula_L: [11], scapula_R: [12], clavicle_L: [11], clavicle_R: [12],
  pelvis_L: [23], pelvis_R: [24], sacrum: [23, 24], L4: [23, 24], L5: [23, 24], T12: [11, 12, 23, 24],
  C5: [7, 8, 11, 12], C6: [11, 12], C7: [11, 12],
};

let tracker = null;

async function createTracker(base, model) {
  const { FilesetResolver, PoseLandmarker } = await import(base + "vision_bundle.mjs");
  const fileset = await FilesetResolver.forVisionTasks(base + "wasm");
  const create = (delegate) => PoseLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: model, delegate }, runningMode: "VIDEO", numPoses: 1,
  });
  try { return await create("GPU"); } catch { return create("CPU"); }
}

async function loadTracker() {
  try {
    const local = await fetch(MP_VENDOR + "vision_bundle.mjs", { method: "HEAD" });
    if (local.ok) return await createTracker(MP_VENDOR, MP_VENDOR + "pose_landmarker_lite.task");
  } catch { /* fall back to the CDN */ }
  return createTracker(MP_CDN, MP_MODEL);
}

let uploaded = null; // { file, url } chosen with "Upload a video"; read in this browser only, never sent anywhere

/** Use a video file from the device instead of the webcam for the next run (null = back to the camera). */
export function setUploadFile(file) {
  if (uploaded) URL.revokeObjectURL(uploaded.url);
  uploaded = file ? { file, url: URL.createObjectURL(file) } : null;
}

async function startSource(video) {
  // Rehearsal input: /body/?video=/scan/local/clip.mp4 (same origin only) replaces the webcam.
  const requested = new URLSearchParams(location.search).get("video");
  video.closest(".camera")?.classList.toggle("rear", !!uploaded);
  if (uploaded) {
    Object.assign(video, { src: uploaded.url, loop: true, muted: true });
    await video.play();
    return;
  }
  if (requested) {
    const url = new URL(requested, location.href);
    if (url.origin !== location.origin) throw new Error("Use a test clip served from this CueLab address.");
    Object.assign(video, { src: url.href, loop: true, muted: true });
  } else {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Camera access needs localhost or HTTPS.");
    try {
      video.srcObject = await navigator.mediaDevices.getUserMedia(cameraConstraints());
    } catch (err) {
      throw new Error(cameraError(err));
    }
  }
  await video.play();
  addFlipButton(video.closest(".camera"), video);
}

function stopSource(video) {
  video.pause();
  video.srcObject?.getTracks().forEach((t) => t.stop());
  video.srcObject = null;
  if (video.hasAttribute("src")) { video.removeAttribute("src"); video.load(); }
}

function drawPose(canvas, video, lm) {
  if (canvas.width !== video.videoWidth) { canvas.width = video.videoWidth; canvas.height = video.videoHeight; }
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!lm?.length) return;
  ctx.strokeStyle = LEVELS.info;
  ctx.lineWidth = Math.max(3, canvas.width / 260);
  ctx.lineCap = "round";
  for (const [a, b] of CONNECTIONS) {
    const p = lm[a], q = lm[b];
    if (!p || !q || (p.visibility ?? 1) < 0.5 || (q.visibility ?? 1) < 0.5) continue;
    ctx.beginPath();
    ctx.moveTo(p.x * canvas.width, p.y * canvas.height);
    ctx.lineTo(q.x * canvas.width, q.y * canvas.height);
    ctx.stroke();
  }
}

/** Strongest rule hit in a rep: value past its limit, as a ratio (0 = clean). */
function repScore(rep, ctx) {
  let best = 0;
  for (const name of Object.keys(rep.events ?? {})) {
    for (const f of evaluateEvent(rep, name, ctx)) {
      const ratio = f.threshold ? (f.value > f.threshold ? f.value / f.threshold : f.threshold / Math.max(f.value, 1e-6)) : 1;
      best = Math.max(best, (f.level === "check" ? 2 : 1) + ratio);
    }
  }
  return best;
}

function buildReplay(blocks, recorder, ctx, aspect) {
  const ranked = blocks.flatMap((b) => b.reps).map((rep) => ({ rep, score: repScore(rep, ctx) }))
    .filter((x) => x.score > 0).sort((a, b) => b.score - a.score);
  for (const { rep } of ranked) {
    const clip = recorder.clip(rep.tStart - 300, rep.tEnd + 300, { take: true });
    if (clip.frames.length < 3) { clip.close(); continue; }
    const flags = Object.keys(rep.events).flatMap((name) => evaluateEvent(rep, name, ctx).map((f) => ({ ...f, event: name })));
    const top = flags.sort((a, b) => (b.level === "check") - (a.level === "check"))[0];
    const highlight = [...new Set(flags.flatMap((f) => f.bones.flatMap((b) => BONE_LANDMARKS[b] ?? [])))];
    const targets = {};
    for (const f of flags) if (/^[a-z_]+(_L|_R)?$/.test(f.metric)) targets[f.metric] = f.value > f.threshold ? f.threshold * 0.5 : f.threshold;
    recorder.clear();
    return {
      play: (canvas) => playReplay(canvas, clip, {
        freezeAt: rep.events[top.event]?.t, highlight, level: top.level,
        ghost: (lm) => correctedLandmarks(lm, targets, aspect),
      }),
      note: `Rep ${rep.index}${rep.side ? ` (${rep.side === "L" ? "left" : "right"})` : ""}: ${top.title}. Quarter speed; the dashed outline is the target shape.`,
      close: () => clip.close(),
    };
  }
  recorder.clear();
  return null;
}

/**
 * Runs every drill of the mode. Resolves { mode, demo: false, blocks, replay } or null when cancelled.
 * ui: elements from index.html (video, overlay, guide, count, cue, liveTitle, liveMeta, liveInstruction, repNum,
 * repOf, symMeter, symFill, fatigueNote, liveNext, mute, liveCancel).
 */
export async function runLive({ mode, ctx, ui }) {
  const drills = MODES[mode].drills;
  const state = { cancelled: false, next: false, muted: false };
  ui.liveCancel.onclick = () => { state.cancelled = true; };
  ui.liveNext.onclick = () => { state.next = true; };
  ui.mute.onclick = () => {
    state.muted = !state.muted;
    setMuted(state.muted);
    ui.mute.textContent = state.muted ? "Voice off" : "Voice on";
    ui.mute.setAttribute("aria-pressed", String(state.muted));
  };
  ui.liveTitle.textContent = "Camera setup";
  ui.liveMeta.textContent = "Getting ready";
  ui.liveInstruction.textContent = "Loading the pose tracker…";
  ui.repNum.textContent = "0";
  ui.liveNext.disabled = true;

  tracker ??= await loadTracker();
  if (state.cancelled) return null;
  ui.liveInstruction.textContent = "Starting the camera…";
  await startSource(ui.video);
  const recorder = createRecorder();
  const blocks = [];
  let aspect = 16 / 9;
  try {
    for (let i = 0; i < drills.length && !state.cancelled; i++) {
      aspect = ui.video.videoWidth / ui.video.videoHeight || aspect;
      const result = await runDrill({ mode, drill: drills[i], index: i, total: drills.length, ctx, ui, state, recorder });
      if (result?.reps?.length) blocks.push(result);
    }
  } finally {
    stopSource(ui.video);
    ui.overlay.getContext("2d").clearRect(0, 0, ui.overlay.width, ui.overlay.height);
    ui.cue.hidden = true;
    ui.count.hidden = true;
  }
  if (state.cancelled) { recorder.clear(); return null; }
  if (!blocks.length) { recorder.clear(); throw new Error("No complete reps were recorded. Check the camera view and try again."); }
  return { mode, demo: false, blocks, replay: buildReplay(blocks, recorder, ctx, aspect) };
}

function runDrill({ mode, drill, index, total, ctx, ui, state, recorder }) {
  return new Promise((resolve) => {
    const spec = DRILLS[drill];
    const limit = LIMIT_MS[drill] ?? DEFAULT_LIMIT_MS;
    let guide = mountGuide(ui.guide, spec);
    let session = null, token = null, lastVideoTime = -1, started = 0, hint = "", hintAt = -Infinity, cueTimer = 0, done = false;
    state.next = false;
    ui.liveTitle.textContent = NAMES[drill];
    ui.liveMeta.textContent = `Drill ${index + 1} of ${total} · ${spec.view === "side" ? "stand side-on" : "face the camera"}`;
    ui.liveInstruction.textContent = "Step into the outline.";
    ui.repNum.textContent = "0";
    ui.repOf.textContent = drill === "gait" ? "steps" : `of ${TARGET[drill]} reps`;
    ui.symMeter.hidden = true;
    ui.fatigueNote.hidden = true;
    ui.liveNext.disabled = true;
    ui.liveNext.textContent = index + 1 < total ? "Next drill" : "Finish";

    const finish = () => {
      if (done) return;
      done = true;
      clearInterval(timer);
      clearTimeout(cueTimer);
      guide?.destroy();
      ui.cue.hidden = true;
      resolve(session ? session.end() : null);
    };

    const showCue = (cues) => {
      if (!cues?.length) return;
      const c = cues.find((x) => x.level === "check") ?? cues[0];
      ui.cue.textContent = c.cue;
      ui.cue.classList.toggle("check", c.level === "check");
      ui.cue.hidden = false;
      say(c.cue);
      clearTimeout(cueTimer);
      cueTimer = setTimeout(() => { ui.cue.hidden = true; }, 2500);
    };

    const onRep = () => {
      ui.repNum.textContent = String(session.reps.length);
      beep();
      const sym = Object.entries(session.symmetry() ?? {})
        .filter(([base]) => (SYMMETRY_METRICS[drill] ?? []).includes(base)).sort((a, b) => b[1].diffPct - a[1].diffPct)[0];
      if (sym) {
        const [, s] = sym;
        const w = Math.min(50, s.diffPct / 2);
        ui.symMeter.hidden = false;
        // The meter shows the person's left on the left: the bar grows toward the side with the larger value.
        Object.assign(ui.symFill.style, { width: `${w}%`, left: s.L > s.R ? `${50 - w}%` : "50%",
          background: LEVELS[s.level] ?? LEVELS.info });
      }
      const f = session.fatigue();
      ui.fatigueNote.hidden = !f || f.level === "ok";
    };

    const begin = async (aspect) => {
      const mine = token = {};
      await countdown((n) => {
        if (token !== mine || state.cancelled || state.next) return false;
        ui.count.hidden = false;
        ui.count.textContent = String(n);
        say(String(n));
        return true;
      });
      ui.count.hidden = true;
      if (token !== mine || state.cancelled || done) return;
      guide.destroy();
      guide = null;
      session = createSession({
        mode, drill, aspect,
        evaluate: (rep, ev) => evaluateEvent(rep, ev, ctx).map((f) => ({ cue: f.cue, level: f.level, bones: f.bones })),
        onEvent: (_name, _rep, cues) => showCue(cues),
        onRep,
      });
      started = performance.now();
      ui.liveInstruction.textContent = spec.say;
      ui.liveNext.disabled = false;
      say(`Go. ${spec.say}`);
    };

    const tick = () => {
      if (state.cancelled || state.next) return finish();
      const video = ui.video;
      if (video.readyState < 2 || video.currentTime === lastVideoTime) return;
      lastVideoTime = video.currentTime;
      const now = performance.now();
      const aspect = video.videoWidth / video.videoHeight;
      const { landmarks, worldLandmarks } = tracker.detectForVideo(video, now);
      const lm = landmarks?.[0] ?? [];
      const world = worldLandmarks?.[0] ?? null;
      drawPose(ui.overlay, video, lm);
      if (!session) {
        const setup = checkSetup(analyzePose(lm, aspect), lm, drill);
        guide?.update(setup);
        if (setup.ok) {
          if (!token) begin(aspect).catch(() => { token = null; });
        } else {
          token = null;
          ui.liveInstruction.textContent = setup.message;
          if (setup.message !== hint || now - hintAt > 6000) { hint = setup.message; hintAt = now; say(setup.message); }
        }
        return;
      }
      recorder.add(now, video, lm);
      session.push({ t: now, lm, world, aspect });
      if (session.reps.length >= TARGET[drill] || now - started > limit) finish();
    };

    const timer = setInterval(() => {
      try { tick(); } catch (err) { console.warn("live tick failed", err); finish(); }
    }, 33);
  });
}
