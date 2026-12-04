// 2D front-view bone map: the fallback when the 3D viewer (skeleton3d.js, Codex task A) is missing or WebGL fails.
// Same API as mountSkeleton() so the app can use either. The person faces the viewer: their right is on the left.
import { BONE_IDS, LEVELS, boneName } from "./contract.js";

const NS = "http://www.w3.org/2000/svg";
const IVORY = "#e9e1cd";

// Bone id -> [shape, attrs]. "line" = a rounded bar from (x1,y1) to (x2,y2) with width w.
function layout() {
  const L = {};
  L.skull = ["ellipse", { cx: 120, cy: 40, rx: 25, ry: 31 }];
  L.mandible = ["path", { d: "M104 66 Q120 84 136 66 L132 62 Q120 74 108 62 Z" }];
  const spine = [];
  for (let i = 1; i <= 7; i++) spine.push([`C${i}`, 6, 9]);
  for (let i = 1; i <= 12; i++) spine.push([`T${i}`, 8, 11]);
  for (let i = 1; i <= 5; i++) spine.push([`L${i}`, 10, 15]);
  let y = 84;
  for (const [id, h, w] of spine) {
    L[id] = ["rect", { x: 120 - w / 2, y, width: w, height: h - 1.5, rx: 2 }];
    y += h;
  }
  L.sacrum = ["path", { d: `M108 ${y} L132 ${y} L126 ${y + 26} L114 ${y + 26} Z` }];
  L.coccyx = ["path", { d: `M115 ${y + 28} L125 ${y + 28} L120 ${y + 38} Z` }];
  L.sternum = ["rect", { x: 115, y: 124, width: 10, height: 52, rx: 4, class: "outline" }];
  L.ribs_R = ["path", { d: "M112 122 Q78 130 80 170 Q84 196 112 204", class: "outline thick" }];
  L.ribs_L = ["path", { d: "M128 122 Q162 130 160 170 Q156 196 128 204", class: "outline thick" }];
  const pair = (name, shape, right, left) => { L[`${name}_R`] = [shape, right]; L[`${name}_L`] = [shape, left]; };
  pair("clavicle", "line", { x1: 112, y1: 116, x2: 74, y2: 110, w: 6 }, { x1: 128, y1: 116, x2: 166, y2: 110, w: 6 });
  pair("scapula", "path", { d: "M74 116 L100 122 L86 168 Z", class: "faint" }, { d: "M166 116 L140 122 L154 168 Z", class: "faint" });
  pair("humerus", "line", { x1: 68, y1: 116, x2: 58, y2: 208, w: 11 }, { x1: 172, y1: 116, x2: 182, y2: 208, w: 11 });
  pair("radius", "line", { x1: 52, y1: 214, x2: 40, y2: 294, w: 6 }, { x1: 188, y1: 214, x2: 200, y2: 294, w: 6 });
  pair("ulna", "line", { x1: 61, y1: 214, x2: 51, y2: 296, w: 6 }, { x1: 179, y1: 214, x2: 189, y2: 296, w: 6 });
  pair("hand", "ellipse", { cx: 44, cy: 316, rx: 10, ry: 17 }, { cx: 196, cy: 316, rx: 10, ry: 17 });
  pair("pelvis", "path", { d: `M118 ${y + 2} Q84 ${y - 6} 80 ${y + 18} Q86 ${y + 40} 112 ${y + 42} Z` },
    { d: `M122 ${y + 2} Q156 ${y - 6} 160 ${y + 18} Q154 ${y + 40} 128 ${y + 42} Z` });
  pair("femur", "line", { x1: 94, y1: 312, x2: 100, y2: 404, w: 13 }, { x1: 146, y1: 312, x2: 140, y2: 404, w: 13 });
  pair("patella", "circle", { cx: 100, cy: 412, r: 7 }, { cx: 140, cy: 412, r: 7 });
  pair("tibia", "line", { x1: 104, y1: 422, x2: 106, y2: 500, w: 9 }, { x1: 136, y1: 422, x2: 134, y2: 500, w: 9 });
  pair("fibula", "line", { x1: 91, y1: 424, x2: 93, y2: 498, w: 5 }, { x1: 149, y1: 424, x2: 147, y2: 498, w: 5 });
  pair("foot", "ellipse", { cx: 97, cy: 514, rx: 14, ry: 8 }, { cx: 143, cy: 514, rx: 14, ry: 8 });
  return L;
}

export const BONES2D_IDS = Object.keys(layout());

export function mountBones2D(el) {
  const L = layout();
  el.innerHTML = `
    <div class="bones2d">
      <svg viewBox="0 0 240 530" role="img" aria-label="Front view of the skeleton">
        <g class="bones"></g>
        <text x="8" y="524" class="side">Right</text><text x="232" y="524" class="side" text-anchor="end">Left</text>
      </svg>
      <p class="tip" hidden></p>
    </div>`;
  const svg = el.querySelector("svg"), g = el.querySelector(".bones"), tip = el.querySelector(".tip");
  const nodes = {};
  for (const id of BONE_IDS) {
    const [shape, a] = L[id];
    const n = document.createElementNS(NS, shape === "line" ? "line" : shape);
    const attrs = { ...a };
    const cls = ["bone", attrs.class ?? ""].join(" ").trim();
    delete attrs.class;
    if (shape === "line") { n.setAttribute("stroke-width", attrs.w); delete attrs.w; }
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    n.setAttribute("class", cls + (shape === "line" ? " bar" : ""));
    n.dataset.bone = id;
    const title = document.createElementNS(NS, "title");
    title.textContent = boneName(id);
    n.append(title);
    g.append(n);
    nodes[id] = n;
  }
  let clickFn = null;
  const onClick = (e) => {
    const id = e.target.closest?.("[data-bone]")?.dataset.bone;
    if (id && clickFn) clickFn(id);
  };
  svg.addEventListener("click", onClick);
  const api = {
    ready: Promise.resolve({ source: "2d", bones: [...BONE_IDS] }),
    setHighlights(list) {
      api.clearHighlights();
      for (const h of list) {
        const n = nodes[h.bone];
        if (!n) continue;
        n.classList.add("hl", h.level);
        n.style.setProperty("--hl", LEVELS[h.level] ?? LEVELS.info);
      }
    },
    clearHighlights() {
      for (const n of Object.values(nodes)) { n.classList.remove("hl", "watch", "check", "info", "focus"); n.style.removeProperty("--hl"); }
      tip.hidden = true;
    },
    focus(id) {
      for (const n of Object.values(nodes)) n.classList.remove("focus");
      if (!nodes[id]) return;
      nodes[id].classList.add("focus");
      tip.textContent = boneName(id);
      tip.hidden = false;
    },
    onBoneClick(fn) { clickFn = fn; },
    // The 2D map has no poses, views or morph; these keep the viewer API whole.
    setView() {}, setPose() {}, setPoses() {}, setMorph() {}, setScale() {}, setSpine() {},
    async snapshot({ width = 480, height = 1060 } = {}) {
      const img = new Image();
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(inlinePaint(svg, nodes, width, height));
      await img.decode();
      const c = Object.assign(document.createElement("canvas"), { width, height });
      c.getContext("2d").drawImage(img, 0, 0, width, height);
      return new Promise((res) => c.toBlob(res, "image/png"));
    },
    dispose() { svg.removeEventListener("click", onClick); el.innerHTML = ""; },
  };
  return api;
}

// Inline fill/stroke so the serialized SVG renders without the page's stylesheet.
function inlinePaint(svg, nodes, width, height) {
  const doc = svg.cloneNode(true);
  doc.setAttribute("xmlns", NS);
  doc.setAttribute("width", width);
  doc.setAttribute("height", height);
  for (const n of doc.querySelectorAll("[data-bone]")) {
    const live = nodes[n.getAttribute("data-bone")];
    const color = live.classList.contains("hl") ? live.style.getPropertyValue("--hl") : IVORY;
    const outline = live.classList.contains("outline");
    const bar = live.classList.contains("bar");
    if (bar || outline) { n.setAttribute("stroke", color); n.setAttribute("stroke-linecap", "round"); n.setAttribute("fill", "none"); }
    else n.setAttribute("fill", color);
    if (outline) n.setAttribute("stroke-width", live.classList.contains("thick") ? "5" : "2");
    if (live.classList.contains("faint") && !live.classList.contains("hl")) n.setAttribute("opacity", "0.35");
  }
  for (const t of doc.querySelectorAll("text")) t.setAttribute("fill", "#9caec4");
  return new XMLSerializer().serializeToString(doc);
}
