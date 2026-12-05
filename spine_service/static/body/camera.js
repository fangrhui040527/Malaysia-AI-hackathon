import { FIGURES } from "../scan/figures.js";
import { DRILLS, LEVELS } from "./contract.js";

const FEET = [27, 28, 29, 30];
const MESSAGES = {
  turn_side: "Turn side-on to the camera",
  face_camera: "Face the camera",
  step_back: "Step back a little",
  step_closer: "Step a little closer",
  feet_out: "Step back so your feet are in view",
  not_visible: "Step into view so we can see your head to your knees",
};

function visible(p) {
  return p && Number.isFinite(p.x) && Number.isFinite(p.y) && (p.visibility ?? 1) >= 0.5
    && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;
}

// Only the optional jump setup reserves space. Capture always uses the full image.
const fullFrame = {top:0,side:0,bottom:1}, jumpFrame = {top:.20,side:.02,bottom:.98};
const bounds = mode => mode === "jump" ? jumpFrame : fullFrame;
export const staleFrameMs = 400;

export function framingIssue({lm,aspect = 1}, mode = "full") {
  const setup = mode !== "capture", {top,side,bottom} = bounds(mode);
  const has = i => visible(lm?.[i]);
  const head = [0,7,8].filter(has);
  if (!head.length) return "Bring your head into view";
  if (![11,12,23,24].every(has)) return "Show both shoulders and hips";
  if (![25,26,27,28].every(has) || !(has(29) || has(31)) || !(has(30) || has(32))) {
    return setup ? "Step back until both knees and feet are visible" : "Keep both knees and feet in view";
  }
  for (const [i,part] of [[13,"elbow"],[15,"wrist"]]) {
    if (!has(i) && !has(i+1)) return `Show both ${part}s`;
    if (!has(i) || !has(i+1)) return `Keep your ${has(i) ? "right" : "left"} ${part} in view`;
  }

  // The nose and ears sit below the crown. Leave an estimated allowance
  // based on torso size, even when the model has no point on top of the head.
  const torso = Math.hypot((lm[11].x+lm[12].x-lm[23].x-lm[24].x)*aspect,
    lm[11].y+lm[12].y-lm[23].y-lm[24].y)/2;
  if (setup && torso < .05) return "Step closer so your body is clear";
  const crown = Math.min(...head.map(i => lm[i].y)) - .24*torso;
  if (crown < top) {
    return top ? "Step back or tilt the camera up for jump space" : "Your head may be out of view";
  }
  const points = lm.filter(p => p && (p.visibility ?? 1) >= .5);
  if (points.some(p => p.y < top)) {
    return top ? "Keep clear of the shaded jump space" : "Check the top of the frame";
  }
  if (points.some(p => p.y > bottom)) return "Leave room below your feet";
  if (points.some(p => p.x < side || p.x > 1-side)) return "Move toward the centre";
  return "";
}

// Advance only on fresh, well-framed observations. A frozen camera must
// never finish a countdown on the strength of one good frame.
export function framingCountdown() {
  let readyAt, last;
  return (t,issue) => {
    if (issue || t-last > staleFrameMs) readyAt = undefined;
    last = t;
    if (issue) return null;
    readyAt ??= t+600;
    return t < readyAt ? null : Math.max(0,Math.ceil((readyAt+5000-t)/1000));
  };
}

export function drawFraming(canvas,ok,mode) {
  const ctx = canvas.getContext("2d"), {width:w,height:h} = canvas;
  const {top,side,bottom} = bounds(mode);
  ctx.save();
  ctx.fillStyle = "rgba(11,18,32,.55)";
  ctx.fillRect(0,0,w,h*top);
  ctx.strokeStyle = ok ? LEVELS.info : LEVELS.watch;
  ctx.lineWidth = Math.max(2,h/220)*(side ? 1 : 2); // Half the edge stroke is clipped.
  ctx.setLineDash([h/44,h/65]);
  ctx.strokeRect(w*side,h*top,w*(1-2*side),h*(bottom-top));
  ctx.restore();
}

export function checkSetup(analysis, lm, drill) {
  const spec = DRILLS[drill];
  if (!spec) throw new RangeError(`Unknown drill: ${drill}`);
  const issues = [];
  if (!analysis?.present) issues.push("not_visible");
  else {
    if (!analysis[spec.view]) issues.push(spec.view === "side" ? "turn_side" : "face_camera");
    if (spec.feet && !FEET.every((index) => visible(lm?.[index]))) issues.push("feet_out");
    if (analysis.distance === "near") issues.push("step_back");
    if (analysis.distance === "far") issues.push("step_closer");
    if (!analysis.body) issues.push("not_visible");
  }
  return { ok: issues.length === 0, issues, message: MESSAGES[issues[0]] ?? "Hold there. You're in view." };
}

export function mountGuide(el, { view }) {
  const guide = el.ownerDocument.createElement("div");
  guide.className = "body-position-guide";
  guide.setAttribute("aria-hidden", "true");
  guide.innerHTML = FIGURES[view === "side" ? "side" : "front"];
  Object.assign(guide.style, {
    position: "absolute", inset: "7% 0 17%", display: "grid", placeItems: "center",
    color: LEVELS.watch, opacity: "0.68", pointerEvents: "none",
  });
  Object.assign(guide.firstElementChild.style, { width: "100%", height: "100%", maxWidth: "340px" });
  el.append(guide);
  return {
    update(result) {
      guide.style.color = result.ok ? LEVELS.info : LEVELS.watch;
      guide.dataset.ok = String(result.ok);
    },
    destroy() { guide.remove(); },
  };
}

export async function countdown(say, n = 3) {
  for (let remaining = n; remaining > 0; remaining -= 1) {
    // The callback can cancel when the camera view changes during the countdown.
    if (say(String(remaining)) === false) return;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}
