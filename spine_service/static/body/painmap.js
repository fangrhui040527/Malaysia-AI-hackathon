// Tap-where-it-hurts body map for the start screen. Front and back figures; region ids from contract PAIN_REGIONS.
// The figures face the viewer on the front, so the person's right is on the viewer's left there.
import { PAIN_REGIONS } from "./contract.js";

const NS = "http://www.w3.org/2000/svg";

// [figure, shape, attrs]: front figure centred at x=80, back figure at x=240.
const SPOTS = {
  head: ["front", "circle", { cx: 80, cy: 30, r: 20 }],
  shoulder_R: ["front", "circle", { cx: 46, cy: 82, r: 12 }],
  shoulder_L: ["front", "circle", { cx: 114, cy: 82, r: 12 }],
  elbow_R: ["front", "circle", { cx: 36, cy: 140, r: 10 }],
  elbow_L: ["front", "circle", { cx: 124, cy: 140, r: 10 }],
  wrist_R: ["front", "circle", { cx: 28, cy: 192, r: 11 }],
  wrist_L: ["front", "circle", { cx: 132, cy: 192, r: 11 }],
  hip_R: ["front", "circle", { cx: 64, cy: 186, r: 13 }],
  hip_L: ["front", "circle", { cx: 96, cy: 186, r: 13 }],
  knee_R: ["front", "circle", { cx: 64, cy: 262, r: 11 }],
  knee_L: ["front", "circle", { cx: 96, cy: 262, r: 11 }],
  shin_R: ["front", "ellipse", { cx: 64, cy: 298, rx: 8, ry: 17 }],
  shin_L: ["front", "ellipse", { cx: 96, cy: 298, rx: 8, ry: 17 }],
  ankle_R: ["front", "circle", { cx: 64, cy: 336, r: 10 }],
  ankle_L: ["front", "circle", { cx: 96, cy: 336, r: 10 }],
  neck: ["back", "rect", { x: 231, y: 50, width: 18, height: 20, rx: 6 }],
  upper_back: ["back", "rect", { x: 214, y: 74, width: 52, height: 70, rx: 12 }],
  lower_back: ["back", "rect", { x: 218, y: 146, width: 44, height: 38, rx: 10 }],
};

function silhouette(cx) {
  // Head, neck, torso, arms and legs as soft shapes behind the tappable spots.
  return `
    <circle cx="${cx}" cy="30" r="20"/>
    <rect x="${cx - 8}" y="48" width="16" height="22" rx="6"/>
    <path d="M${cx - 34} 72 Q${cx} 64 ${cx + 34} 72 L${cx + 30} 150 Q${cx + 28} 180 ${cx + 26} 196 L${cx - 26} 196 Q${cx - 28} 180 ${cx - 30} 150 Z"/>
    <path d="M${cx - 34} 74 L${cx - 46} 140 L${cx - 54} 196" class="limb"/>
    <path d="M${cx + 34} 74 L${cx + 46} 140 L${cx + 54} 196" class="limb"/>
    <path d="M${cx - 16} 196 L${cx - 16} 262 L${cx - 16} 340" class="limb"/>
    <path d="M${cx + 16} 196 L${cx + 16} 262 L${cx + 16} 340" class="limb"/>`;
}

/**
 * Mounts the map. Returns { selected(): string[], set(ids), clear(), destroy() }.
 * onChange(ids) fires after each tap.
 */
export function mountPainMap(el, { onChange = () => {}, selected = [] } = {}) {
  const chosen = new Set(selected);
  el.innerHTML = `
    <svg class="painmap" viewBox="0 0 320 360" role="group" aria-label="Tap where it hurts">
      <g class="body" aria-hidden="true">${silhouette(80)}${silhouette(240)}</g>
      <text x="80" y="356" class="cap" aria-hidden="true">Front</text>
      <text x="240" y="356" class="cap" aria-hidden="true">Back</text>
      <text x="14" y="70" class="side" aria-hidden="true">R</text>
      <text x="146" y="70" class="side" aria-hidden="true">L</text>
      <text x="174" y="70" class="side" aria-hidden="true">L</text>
      <text x="306" y="70" class="side" aria-hidden="true">R</text>
      <g class="spots"></g>
    </svg>`;
  const g = el.querySelector(".spots");
  const nodes = {};
  for (const [id, [, shape, attrs]] of Object.entries(SPOTS)) {
    const n = document.createElementNS(NS, shape);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    n.setAttribute("class", "spot");
    n.setAttribute("role", "checkbox");
    n.setAttribute("tabindex", "0");
    n.setAttribute("aria-label", PAIN_REGIONS[id].label);
    n.dataset.id = id;
    const title = document.createElementNS(NS, "title");
    title.textContent = PAIN_REGIONS[id].label;
    n.append(title);
    g.append(n);
    nodes[id] = n;
  }
  const paint = () => {
    for (const [id, n] of Object.entries(nodes)) {
      n.classList.toggle("on", chosen.has(id));
      n.setAttribute("aria-checked", String(chosen.has(id)));
    }
  };
  const toggle = (id) => {
    chosen.has(id) ? chosen.delete(id) : chosen.add(id);
    paint();
    onChange([...chosen]);
  };
  const onClick = (e) => {
    const id = e.target.closest?.(".spot")?.dataset.id;
    if (id) toggle(id);
  };
  const onKey = (e) => {
    const id = e.target.closest?.(".spot")?.dataset.id;
    if (id && (e.key === " " || e.key === "Enter")) { e.preventDefault(); toggle(id); }
  };
  g.addEventListener("click", onClick);
  g.addEventListener("keydown", onKey);
  paint();
  return {
    selected: () => [...chosen],
    set(ids) { chosen.clear(); ids.forEach((i) => chosen.add(i)); paint(); },
    clear() { chosen.clear(); paint(); onChange([]); },
    destroy() { g.removeEventListener("click", onClick); g.removeEventListener("keydown", onKey); el.innerHTML = ""; },
  };
}

// Exported for tests: every contract region has a spot.
export const PAIN_SPOT_IDS = Object.keys(SPOTS);
