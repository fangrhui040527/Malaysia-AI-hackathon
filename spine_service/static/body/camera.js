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

function visibleFoot(p) {
  return p && (p.visibility ?? 1) >= 0.5
    && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;
}

export function checkSetup(analysis, lm, drill) {
  const spec = DRILLS[drill];
  if (!spec) throw new RangeError(`Unknown drill: ${drill}`);
  const issues = [];
  if (!analysis?.present) issues.push("not_visible");
  else {
    if (!analysis[spec.view]) issues.push(spec.view === "side" ? "turn_side" : "face_camera");
    if (spec.feet && !FEET.every((index) => visibleFoot(lm?.[index]))) issues.push("feet_out");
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
