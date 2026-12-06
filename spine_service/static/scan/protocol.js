// Pure scan-protocol logic: no DOM, no camera. Unit-tested with `node --test tests/js/protocol.test.mjs`.
// Landmarks follow MediaPipe Pose (33 points, normalized 0..1, raw = unmirrored camera image).
import { REGION_NAMES as SHARED_REGION_NAMES, levelLabel } from "../app/wording.js";


export const LM = {
  NOSE: 0, L_EAR: 7, R_EAR: 8, L_SH: 11, R_SH: 12, L_WR: 15, R_WR: 16,
  L_HIP: 23, R_HIP: 24, L_KNEE: 25, R_KNEE: 26, L_ANK: 27, R_ANK: 28,
};

export const LEAN_MIN_DEG = 10;   // side bends: upper body tilted at least this far before measuring
export const HOLD_MS = 2000;      // steady time per repeat
export const REST_MS = 1500;      // relax between repeats
export const MIN_OK_FRAMES = 6;   // spine-model frames that passed quality, per repeat
export const STUCK_MS = 10000;    // show "capture anyway / skip" after this
export const WALK_MS = 6000;

// step.id values are the service's FrameIn.step names. Keep them in sync.
export const STEPS = [
  {
    id: "front_stance", short: "Front", title: "Face the camera",
    instruction: "Stand tall, feet apart, arms relaxed by your sides.",
    say: "Step one. Face the camera. Stand tall with your arms relaxed by your sides.",
    checks: ["body", "distance", "front", "still"], repeats: 3, figure: "front",
  },
  {
    id: "side_stance", short: "Side", title: "Turn sideways",
    instruction: "Turn so one shoulder points at the camera. Look straight ahead.",
    say: "Step two. Turn sideways, so one shoulder points at the camera. Look straight ahead.",
    checks: ["body", "distance", "side", "head", "still"], repeats: 3, figure: "side",
  },
  {
    id: "back_stance", short: "Back", title: "Back to the camera",
    instruction: "Turn around so your back faces the camera. Stand tall.",
    say: "Step three. Turn around, so your back faces the camera. Stand tall.",
    checks: ["body", "distance", "back", "still"], repeats: 3, figure: "back",
  },
  {
    id: "side_bend_left", short: "Bend L", title: "Bend to your left",
    instruction: "Keep your back to the camera. Slide your left hand down the side of your leg, as far as is comfortable.",
    say: "Step four. Keep your back to the camera. Slide your left hand down the side of your leg, as far as is comfortable.",
    checks: ["body", "back", "leanLeft", "still"], repeats: 2, figure: "bendLeft",
  },
  {
    id: "side_bend_right", short: "Bend R", title: "Bend to your right",
    instruction: "Keep your back to the camera. Slide your right hand down the side of your leg, as far as is comfortable.",
    say: "Step five. Now the other way. Slide your right hand down the side of your leg, as far as is comfortable.",
    checks: ["body", "back", "leanRight", "still"], repeats: 2, figure: "bendRight",
  },
  {
    id: "shoulder_abduction", short: "Arms", title: "Arms out wide",
    instruction: "Face the camera. Lift both arms out to the side, to shoulder height.",
    say: "Step six. Turn to face the camera. Lift both arms out to the side, up to shoulder height.",
    checks: ["body", "front", "arms", "still"], repeats: 3, figure: "arms",
  },
  {
    id: "walking", short: "Walk", title: "Walk toward the camera",
    instruction: "Walk slowly toward the camera, then back to your spot.",
    say: "Last step. Walk slowly toward the camera, then back to your spot.",
    checks: ["present"], repeats: 1, figure: "walk", timedMs: WALK_MS,
  },
];

export const CHECK_LABELS = {
  present: "You are in the picture",
  body: "Head to knees in view",
  distance: "Good distance",
  front: "Facing the camera",
  side: "Side-on to the camera",
  head: "Head facing forward",
  back: "Back to the camera",
  leanLeft: "Leaning to your left",
  leanRight: "Leaning to your right",
  arms: "Arms out to the side",
  still: "Holding still",
};

const HINTS = {
  present: "Step into the picture",
  body: "Step back until your head and knees are both in the picture",
  far: "Come a little closer",
  near: "Step back a little",
  front: "Turn to face the camera",
  side: "Turn sideways, one shoulder toward the camera",
  head: "Look straight ahead, not at the screen",
  back: "Turn around, back to the camera",
  leanLeft: "Slide your left hand down the side of your leg",
  leanRight: "Slide your right hand down the side of your leg",
  arms: "Lift both arms out to the side",
  still: "Great. Now hold still",
};

const vis = (lm, i) => lm[i].visibility ?? 1;
const inside = (p) => p.x > 0.01 && p.x < 0.99 && p.y > 0.01 && p.y < 0.99;

// aspect = videoWidth / videoHeight, so x and y distances are comparable.
export function analyzePose(lm, aspect = 4 / 3) {
  if (!lm || lm.length < 33) return { present: false };
  const P = (i) => ({ x: lm[i].x * aspect, y: lm[i].y });
  const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const core = [LM.L_SH, LM.R_SH, LM.L_HIP, LM.R_HIP];
  const present = core.every((i) => vis(lm, i) > 0.5);
  const shoulderMid = mid(P(LM.L_SH), P(LM.R_SH));
  const hipMid = mid(P(LM.L_HIP), P(LM.R_HIP));
  const torso = Math.hypot(shoulderMid.x - hipMid.x, shoulderMid.y - hipMid.y);
  const shoulderW = Math.abs(P(LM.L_SH).x - P(LM.R_SH).x);
  const head = [LM.NOSE, LM.L_EAR, LM.R_EAR];
  // The spine model needs neck to hips; a knee in view keeps the hips well inside the frame.
  // One knee is enough: side-on, the far knee hides behind the near one.
  const knees = [LM.L_KNEE, LM.R_KNEE];

  const body = present
    && core.every((i) => vis(lm, i) > 0.5 && inside(lm[i]))
    && knees.some((i) => vis(lm, i) > 0.5 && inside(lm[i]))
    && head.some((i) => vis(lm, i) > 0.3 && inside(lm[i]));
  const top = Math.min(...head.map((i) => lm[i].y));
  // Head-to-hip span (about half of standing height) works even when the feet are out of frame.
  const height = (lm[LM.L_HIP].y + lm[LM.R_HIP].y) / 2 - top;
  const distance = height < 0.22 ? "far" : height > 0.55 ? "near" : "ok";

  const ratio = torso > 0 ? shoulderW / torso : 0;
  // Unmirrored image: facing the camera puts the person's LEFT shoulder on the image RIGHT.
  const leftOnRight = lm[LM.L_SH].x > lm[LM.R_SH].x;
  const front = present && ratio > 0.45 && leftOnRight;
  const back = present && ratio > 0.45 && !leftOnRight;
  const side = present && ratio < 0.28;
  // Side-on and looking ahead, the ears overlap in the image. Turning toward the screen spreads them and
  // inflates the neck angle (real clips: spread <0.10 of torso -> neck 6-14 deg; 0.14-0.20 -> 23-34 deg).
  const earSpread = torso > 0 ? Math.abs(P(LM.L_EAR).x - P(LM.R_EAR).x) / torso : 1;
  const headAhead = present && earSpread < 0.11;
  // Side bends: tilt of the hips-to-shoulders line from vertical, + = toward image right. With the back to the
  // camera, image right is the person's right (evaluated together with the "back" check).
  const leanDeg = torso > 0 ? (Math.atan2(shoulderMid.x - hipMid.x, hipMid.y - shoulderMid.y) * 180) / Math.PI : 0;
  const leanLeft = present && leanDeg < -LEAN_MIN_DEG;
  const leanRight = present && leanDeg > LEAN_MIN_DEG;
  const wristsUp = [[LM.L_WR, LM.L_SH], [LM.R_WR, LM.R_SH]]
    .every(([w, s]) => vis(lm, w) > 0.5 && P(w).y < P(s).y + 0.25 * torso);
  const span = Math.abs(P(LM.L_WR).x - P(LM.R_WR).x);
  const arms = present && wristsUp && span > 2.2 * shoulderW && span > 1.2 * torso;

  return {
    present, body, distance, height, ratio, front, back, side, headAhead, earSpread, leanDeg, leanLeft, leanRight, arms,
    shoulderMid, hipMid, torso,
  };
}

export function evaluateStep(step, a, still) {
  const checklist = step.checks.map((id) => {
    let ok;
    if (!a.present) ok = false;
    else if (id === "still") ok = still;
    else if (id === "distance") ok = a.distance === "ok";
    else if (id === "head") ok = a.headAhead;
    else ok = Boolean(a[id]);
    return { id, label: CHECK_LABELS[id], ok };
  });
  const failing = checklist.find((c) => !c.ok);
  let message = null;
  if (!a.present) message = HINTS.present;
  else if (failing?.id === "leanLeft" && a.leanRight) message = "Lean to your left, not your right";
  else if (failing?.id === "leanRight" && a.leanLeft) message = "Lean to your right, not your left";
  else if (failing) message = failing.id === "distance" ? HINTS[a.distance] : HINTS[failing.id];
  return { ok: !failing, failing: failing ? failing.id : null, message, checklist };
}

export class Steadiness {
  constructor(windowMs = 600, tolerance = 0.02) {
    this.windowMs = windowMs;
    this.tolerance = tolerance;
    this.samples = [];
  }

  push(t, a) {
    if (!a.present) { this.samples = []; return; }
    this.samples.push({ t, v: [a.shoulderMid.x, a.shoulderMid.y, a.hipMid.x, a.hipMid.y] });
    while (this.samples.length && t - this.samples[0].t > this.windowMs) this.samples.shift();
  }

  isStill(t) {
    if (!this.samples.length || t - this.samples[0].t < this.windowMs * 0.8) return false;
    for (let k = 0; k < 4; k++) {
      const vals = this.samples.map((s) => s.v[k]);
      if (Math.max(...vals) - Math.min(...vals) > this.tolerance) return false;
    }
    return true;
  }
}

// Person crop in pixels for the spine model: padded landmark box at 3:4 (the model's 192x256 input).
export function cropBox(lm, W, H, pad = 0.12, ratio = 0.75) {
  const pts = (lm || []).filter((p) => (p.visibility ?? 1) > 0.3);
  if (pts.length < 5) return null;
  let x0 = Math.min(...pts.map((p) => p.x)) * W, x1 = Math.max(...pts.map((p) => p.x)) * W;
  let y0 = Math.min(...pts.map((p) => p.y)) * H, y1 = Math.max(...pts.map((p) => p.y)) * H;
  const bw = x1 - x0, bh = y1 - y0;
  x0 -= bw * pad; x1 += bw * pad; y0 -= bh * pad; y1 += bh * pad;
  let w = x1 - x0, h = y1 - y0;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  if (w / h < ratio) w = h * ratio; else h = w / ratio;
  w = Math.min(w, W); h = Math.min(h, H);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  return {
    x: Math.round(clamp(cx - w / 2, 0, W - w)), y: Math.round(clamp(cy - h / 2, 0, H - h)),
    w: Math.round(w), h: Math.round(h),
  };
}

export const REGION_NAMES = SHARED_REGION_NAMES;

export function statusCopy(status) {
  return {
    normal: { label: levelLabel("normal"), line: "Within the typical range for this measurement." },
    watch: { label: levelLabel("watch"), line: "A little outside the typical range. Worth scanning again in a few weeks." },
    check: { label: levelLabel("check"), line: "Outside the typical range. A check-up with a physiotherapist is recommended." },
    unknown: { label: levelLabel("unknown"), line: "This could not be measured clearly in this scan." },
  }[status] ?? { label: status, line: "" };
}
