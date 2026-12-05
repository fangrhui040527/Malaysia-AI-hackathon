// Live session for the main /body/ app: camera -> MediaPipe Pose -> Codex B's session engine, drill by drill.
// Frames stay in this tab: the recorder keeps a short in-memory ring for the worst-rep replay and is cleared after.
// app.js imports this module only when the user presses "Start with camera", so a missing engine fails softly.
import { addFlipButton, cameraConstraints, cameraError, isPhone } from "./mobile.js";
import { analyzePose } from "../scan/protocol.js";
import { correctedLandmarks } from "./angles.js";
import { checkSetup, countdown, drawFraming, framingCountdown, framingIssue, mountGuide, staleFrameMs } from "./camera.js";
import { DRILLS, LEVELS, MODES } from "./contract.js";
import { createRecorder, playReplay } from "./replay.js";
import { SYMMETRY_METRICS, evaluateEvent } from "./rules.js";
import { captureMs, handAxes, handEdges, skeletonPoints } from "./motion-clip.js";
import { createSession } from "./session.js";
import { createMovementCheck, movementTable } from "./movement.js";
import { beep, say, setMuted } from "./voice.js";

const MP_CDN = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/";
const MP_MODEL = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";
const MP_VENDOR = new URL("../scan/vendor/", import.meta.url).href;
const HAND_MODEL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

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

let trackerReady = null, handsReady = null;

async function createTracker(base, model, hands = false) {
  const { FilesetResolver, PoseLandmarker, HandLandmarker } = await import(base + "vision_bundle.mjs");
  const fileset = await FilesetResolver.forVisionTasks(base + "wasm");
  const create = (delegate) => (hands ? HandLandmarker : PoseLandmarker).createFromOptions(fileset, {
    baseOptions: { modelAssetPath: model, delegate }, runningMode: "VIDEO",
    ...(hands ? {numHands:2} : {numPoses:1}),
  });
  try { return await create("GPU"); } catch { return create("CPU"); }
}

async function loadTracker(hands = false) {
  let model = MP_MODEL;
  if (hands) {
    const path = new URL("./models/hand_landmarker.task", import.meta.url).href;
    model = (await fetch(path,{method:"HEAD"})).ok ? path : HAND_MODEL;
  }
  try {
    const local = await fetch(MP_VENDOR + "vision_bundle.mjs", { method: "HEAD" });
    if (local.ok) return await createTracker(MP_VENDOR, hands ? model : MP_VENDOR + "pose_landmarker_lite.task", hands);
  } catch { /* fall back to the CDN */ }
  return createTracker(MP_CDN, model, hands);
}

function readHands(state,input,t) {
  try { return state.hands?.detectForVideo(input,t).landmarks; }
  catch {
    // Hand inference is optional. Keep the body check and retry next session.
    state.hands = handsReady = null;
  }
}

// Give the detector two wrist close-ups in one pass. Map all landmarks
// back into the same unmirrored video coordinates as the elbows.
function trackHands(state,input,lm,t) {
  const {width:w,height:h} = input, tile = 320;
  const canvas = state.crop ??= Object.assign(document.createElement("canvas"),{width:tile*2,height:tile});
  const ctx = canvas.getContext("2d");
  const distance = (p,q) => p && q ? Math.hypot((p.x-q.x)*w,(p.y-q.y)*h) : 0;
  const crops = [0,1].map(s => {
    const wrist = lm[15+s], index = lm[19+s];
    if (!wrist || !(wrist.x>=0 && wrist.x<=1 && wrist.y>=0 && wrist.y<=1)) return null;
    const size = Math.max(.13*h, 1.75*distance(wrist,lm[13+s]), 1.12*distance(lm[11],lm[12]));
    const centre = index && distance(index,wrist)<.34*size ? index : wrist;
    return {x:(wrist.x+centre.x)*w/2,y:(wrist.y+centre.y)*h/2,size};
  });
  // Avoid duplicate detections of the same hand in overlapping tiles.
  const [a,b] = crops;
  if (a && b) {
    const gap = Math.max(Math.abs(a.x-b.x),Math.abs(a.y-b.y)), size = Math.max(a.size,b.size);
    if (gap < .75*size) {
      crops[0] = {x:(a.x+b.x)/2,y:(a.y+b.y)/2,size:size+gap};
      crops[1] = null;
    }
  }
  try {
    crops.forEach((c,s) => {
      if (c) ctx.drawImage(input,c.x-c.size/2,c.y-c.size/2,c.size,c.size,s*tile,0,tile,tile);
    });
    return (readHands(state,canvas,t) ?? []).flatMap(hand => {
      const slot = hand[0].x < .5 ? 0 : 1, c = crops[slot];
      if (!c) return [];
      return [hand.map(p => {
        const u = p.x*2-slot;
        if (u<0 || u>1 || p.y<0 || p.y>1) return null;
        return {x:(c.x+(u-.5)*c.size)/w,y:(c.y+(p.y-.5)*c.size)/h,z:p.z*2*c.size/w};
      })];
    });
  } finally {
    ctx.clearRect(0,0,canvas.width,canvas.height);
  }
}

let uploaded = null; // { file, url } chosen with "Upload a video"; read in this browser only, never sent anywhere

/** Use a video file from the device instead of the webcam for the next run (null = back to the camera). */
export function setUploadFile(file) {
  if (uploaded) URL.revokeObjectURL(uploaded.url);
  uploaded = file ? { file, url: URL.createObjectURL(file) } : null;
}

async function startSource(video, state) {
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
      const constraints = cameraConstraints();
      // Hand tracking reads wrist close-ups, so ask desktops for full HD; phones keep their smaller frames.
      if (state.hands && !isPhone()) Object.assign(constraints.video, { width: { ideal: 1920 }, height: { ideal: 1080 } });
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      if (state.cancelled) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      video.srcObject = stream;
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

function drawPose(canvas, video, lm, sample) {
  if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
  }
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
  if (!sample) return;
  ctx.lineWidth = Math.max(1.5,canvas.height/380);
  ctx.strokeStyle = "#ffffff";
  ctx.beginPath();
  for (const [a,b] of handEdges) {
    const p = sample.image[a], q = sample.image[b];
    if (!p || !q) continue;
    ctx.moveTo(p[0]*canvas.height,-p[1]*canvas.height);
    ctx.lineTo(q[0]*canvas.height,-q[1]*canvas.height);
  }
  ctx.stroke();
}

function readFrame(ui, state) {
  const video = ui.video;
  if (video.readyState < 2 || video.currentTime === state.lastVideoTime) return null;
  state.lastVideoTime = video.currentTime;
  const t = performance.now();
  // Both models must see the same instant even if a new frame arrives
  // during pose inference. Reuse and immediately clear the scratch canvas.
  let input = video;
  if (state.hands) {
    input = state.input ??= document.createElement("canvas");
    if (input.width !== video.videoWidth || input.height !== video.videoHeight) {
      input.width = video.videoWidth;
      input.height = video.videoHeight;
    }
    input.getContext("2d").drawImage(video,0,0);
  }
  const pose = state.tracker.detectForVideo(input,t);
  const lm = pose.landmarks?.[0] ?? [];
  const frame = {t,lm,world:pose.worldLandmarks?.[0],aspect:video.videoWidth/video.videoHeight};
  if (state.timed) {
    frame.sample = skeletonPoints({...frame,readHands:state.hands && (() => trackHands(state,input,lm,t))});
    if (input !== video) input.getContext("2d").clearRect(0,0,input.width,input.height);
    const status = [0,1].map(s => {
      const i = 15+s, wrist = frame.sample.image[i];
      if (frame.sample.points[17+s]) {
        // Use the same wrist for the live arm, framing check and replay.
        lm[i] = {...lm[i],x:wrist[0]/frame.aspect,y:-wrist[1],visibility:1};
      }
      return (s ? "Right" : "Left")+" · "+(handAxes(frame.sample,s) ? "Hand" : wrist ? "Wrist only" : "Unclear");
    });
    setText(ui.handStatus,state.hands ? status.join("   /   ") : "Hand tracker unavailable. Only body points will be used.");
  }
  drawPose(ui.overlay,video,lm,frame.sample);
  return frame;
}

function setText(el,text) {
  if (el.textContent !== text) el.textContent = text;
}

async function waitForFraming(ui,state) {
  let mode, advance, last = performance.now();
  ui.liveTitle.textContent = "Check your framing";
  ui.liveMeta.textContent = "Preview only · No movement data kept";
  ui.framingMode.parentElement.hidden = false;
  ui.count.hidden = true;
  while (!state.cancelled) {
    if (ui.framingMode.value !== mode) {
      mode = ui.framingMode.value;
      advance = framingCountdown();
      ui.count.hidden = true;
      ui.liveInstruction.textContent = mode === "jump"
        ? "Stand inside the dashed box from head to feet. Keep the shaded jump space clear until Move now."
        : "Keep your whole body in view. No space is reserved for jumps or overhead reaches. Wait for Move now.";
    }
    if (ui.video.ended || ui.video.srcObject?.active === false || performance.now()-last > 5000) {
      throw new Error("Camera preview stopped. Reconnect the camera and try again.");
    }
    const frame = readFrame(ui,state), t = performance.now();
    if (frame) last = frame.t;
    if (frame || t-last > staleFrameMs) {
      const issue = t-last > staleFrameMs ? "Waiting for a fresh camera frame" : framingIssue(frame,mode);
      const count = advance(t,issue);
      if (count === 0) {
        ui.count.hidden = true;
        ui.framingMode.parentElement.hidden = true;
        return;
      }
      if (!frame) drawPose(ui.overlay,ui.video,[]);
      drawFraming(ui.overlay,!issue,mode);
      ui.count.hidden = count == null;
      ui.cue.hidden = count != null;
      if (count != null) setText(ui.count,String(count));
      else setText(ui.cue,issue || "In view · Hold here");
    }
    await new Promise(resolve => setTimeout(resolve,60));
  }
}

async function runMovement(ui, state, motionTest) {
  if (motionTest) {
    await waitForFraming(ui,state);
    if (state.cancelled) return null;
  }
  const check = createMovementCheck(motionTest);
  ui.liveTitle.textContent = "General body check";
  ui.liveInstruction.textContent = motionTest
    ? "Move now. The camera will stop automatically."
    : "Move freely. Keep the body parts you want to track in view.";
  ui.liveNext.textContent = "Finish check";
  let lastUpdate = -Infinity;
  const start = performance.now(), until = motionTest ? start + captureMs : Infinity;
  let last = start, issue = "", partial;
  while (!state.cancelled && !state.next && performance.now() < until) {
    const frame = readFrame(ui, state);
    if (motionTest) {
      const t = frame?.t ?? performance.now();
      if (t-last > staleFrameMs) {
        issue = "Camera feed interrupted";
        partial ??= {issue,t:last-start};
      }
      if (frame) {
        last = t;
        issue = framingIssue(frame,"capture");
        if (issue) partial ??= {issue,t:t-start};
      }
      ui.cue.hidden = false;
      ui.cue.classList.toggle("check",Boolean(issue));
      setText(ui.cue,`${issue || "Move now"} · ${Math.ceil((until-t)/1000)} s`);
    }
    const angles = frame ? check.push(frame) : {};
    const now = performance.now();
    if (now - lastUpdate >= (frame ? 150 : 600)) {
      lastUpdate = now;
      if (!frame) drawPose(ui.overlay, ui.video, []);
      ui.liveAngles.innerHTML = movementTable(angles);
      const count = Object.keys(angles).length;
      ui.liveMeta.textContent = count ? `Tracking ${count} of 9 angles`
        : frame?.lm.length ? "Tracking visible points" : "Waiting for visible joints";
      ui.liveNext.disabled = !Object.keys(check.positions).length;
      if (ui.video.ended || ui.video.srcObject?.active === false) {
        if (ui.liveNext.disabled) throw new Error("Camera stopped. Reconnect it and try again.");
        ui.liveMeta.textContent = "Camera stopped. Finish to see the angles tracked so far.";
      }
    }
    const delay = motionTest ? Math.max(4,frame ? 33 - (now-frame.t) : 8) : 33;
    await new Promise(resolve => setTimeout(resolve, Math.min(delay, until - performance.now())));
  }
  if (motionTest && !state.cancelled && !Object.keys(check.positions).length) {
    throw new Error("Too little movement data in those 4 seconds. Keep the moving body parts in view and try again.");
  }
  if (state.cancelled) return null;
  const result = check.result();
  if (motionTest && until-last > staleFrameMs) partial ??= {issue:"Camera feed interrupted",t:last-start};
  if (partial) result.partial = partial;
  if (result.clip) result.clip.handsUnavailable = !state.hands;
  return result;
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
    return {
      play: (canvas) => playReplay(canvas, clip, {
        freezeAt: rep.events[top.event]?.t, highlight, level: top.level,
        ghost: (lm) => correctedLandmarks(lm, targets, aspect),
      }),
      note: `Rep ${rep.index}${rep.side ? ` (${rep.side === "L" ? "left" : "right"})` : ""}: ${top.title}. Quarter speed; the dashed outline is the target shape.`,
      close: () => clip.close(),
    };
  }
  return null;
}

/**
 * Returns free movement ranges, guided drill blocks and replay, or null when cancelled.
 * ui: elements from index.html (video, overlay, guide, count, cue, liveTitle, liveMeta, liveInstruction, repNum,
 * repOf, symMeter, symFill, fatigueNote, liveNext, mute, liveCancel).
 */
export async function runLive({ mode, ctx, ui, motionTest = false }) {
  const general = mode === "general";
  const state = { cancelled: false, next: false, muted: false };
  const cancel = new Promise(resolve => {
    ui.liveCancel.onclick = () => { state.cancelled = true; resolve(); };
  });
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
  ui.repNum.parentElement.hidden = general;
  ui.mute.hidden = general;
  ui.liveAngles.hidden = !general;
  ui.liveAngles.replaceChildren();
  ui.fatigueNote.hidden = ui.symMeter.hidden = true;
  ui.liveNext.textContent = general ? "Finish check" : "Finish this drill";
  ui.liveNext.disabled = true;
  const timed = general && motionTest;
  state.timed = timed;
  ui.handStatus.hidden = !timed;
  ui.handStatus.textContent = "";
  ui.liveNext.hidden = timed;

  trackerReady ??= loadTracker().catch(err => { trackerReady = null; throw err; });
  state.tracker = await Promise.race([trackerReady, cancel]);
  if (state.cancelled) return null;
  let recorder;
  function stopHidden() {
    if (document.hidden) {
      ui.liveCancel.onclick();
      stopSource(ui.video);
    }
  }
  try {
    if (timed) {
      document.addEventListener("visibilitychange", stopHidden);
      if (document.hidden) return null;
      ui.liveInstruction.textContent = "Preparing hand tracking with the camera off…";
      handsReady ??= loadTracker(true).catch(() => { handsReady = null; });
      state.hands = await Promise.race([handsReady,cancel,new Promise(resolve => setTimeout(resolve,10000))]);
      if (state.cancelled) return null;
      // Warm up inference on an empty canvas so first-use compilation does
      // not eat into the capture or reuse a prior session's tracked pose.
      const blank = document.createElement("canvas");
      blank.getContext("2d").fillRect(0,0,blank.width,blank.height);
      state.tracker.detectForVideo(blank,performance.now());
      readHands(state,blank,performance.now());
      ui.video.parentElement.classList.add("motion-check");
    }
    ui.liveInstruction.textContent = "Starting the camera. Allow access if asked.";
    await Promise.race([startSource(ui.video, state), cancel]);
    if (state.cancelled) return null;
    if (general) return await runMovement(ui, state, motionTest);
    const drills = MODES[mode].drills;
    recorder = createRecorder();
    const blocks = [];
    let aspect = 16 / 9;
    for (let i = 0; i < drills.length && !state.cancelled; i++) {
      aspect = ui.video.videoWidth / ui.video.videoHeight || aspect;
      const result = await runDrill({ mode, drill: drills[i], index: i, total: drills.length, ctx, ui, state, recorder });
      if (result?.reps?.length) blocks.push(result);
    }
    if (state.cancelled) return null;
    if (!blocks.length) throw new Error("No complete reps were recorded. Check the camera view and try again.");
    return { mode, demo: false, blocks, replay: buildReplay(blocks, recorder, ctx, aspect) };
  } finally {
    if (timed) {
      document.removeEventListener("visibilitychange", stopHidden);
      if (state.input) state.input.width = 0;
      ui.framingMode.parentElement.hidden = true;
      ui.video.parentElement.classList.remove("motion-check");
    }
    recorder?.clear();
    stopSource(ui.video);
    ui.overlay.getContext("2d").clearRect(0, 0, ui.overlay.width, ui.overlay.height);
    ui.cue.hidden = true;
    ui.cue.classList.remove("check");
    ui.count.hidden = true;
  }
}

function runDrill({ mode, drill, index, total, ctx, ui, state, recorder }) {
  return new Promise((resolve) => {
    const spec = DRILLS[drill];
    const limit = LIMIT_MS[drill] ?? DEFAULT_LIMIT_MS;
    let guide = mountGuide(ui.guide, spec);
    let session = null, token = null, started = 0, hint = "", hintAt = -Infinity, cueTimer = 0, done = false;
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
      const frame = readFrame(ui, state);
      if (!frame) return;
      const { t: now, lm, aspect } = frame;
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
      recorder.add(now, ui.video, lm);
      session.push(frame);
      if (session.reps.length >= TARGET[drill] || now - started > limit) finish();
    };

    const timer = setInterval(() => {
      try { tick(); } catch (err) { console.warn("live tick failed", err); finish(); }
    }, 33);
  });
}
