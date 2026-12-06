// Read-only view of a saved report: used by "My reports" and the doctor's inbox.
// Athlete reports draw a full-body figure; non-athlete reports draw the spine only.
import { findings, fmtDate, levelPill, esc } from "./store.js";
import { ANGLE_NOTE, DISCLAIMER, FINDINGS_TITLE, NO_FINDINGS, REGION_NAMES } from "./wording.js";
import { bonesTable, dataFile, fileName } from "./report-data.js";
import { curveDiagram, EXAGGERATE } from "../scan/curve-diagram.js";

const TONE = { check: "#c8443d", watch: "#d1912a", ok: "#2f56e0" };

const PARTS = [ // body regions matched from finding titles
  ["neck", /neck|head/], ["shoulder", /shoulder|arm|elbow|wrist/], ["back", /back|trunk|spine|torso|lean/],
  ["hip", /hip|pelvi/], ["knee", /knee|valgus|cave/], ["ankle", /ankle|foot|heel|landing/],
];

function bodyFigure(items) {
  const hit = {};
  for (const f of items) for (const [part, re] of PARTS) if (re.test(f.text.toLowerCase()) && hit[part] !== "check") hit[part] = f.level;
  const c = (p) => (hit[p] ? TONE[hit[p]] : "#b9c4dc");
  const w = (p) => (hit[p] ? 7 : 5);
  return `<svg viewBox="0 0 120 220" class="fig" role="img" aria-label="Full-body skeleton with the areas that have findings highlighted">
    <circle cx="60" cy="20" r="13" fill="none" stroke="#b9c4dc" stroke-width="4"/>
    <path d="M60 34v12" stroke="${c("neck")}" stroke-width="${w("neck")}" stroke-linecap="round"/>
    <path d="M30 50h60M30 50l-8 42-4 34M90 50l8 42 4 34" fill="none" stroke="${c("shoulder")}" stroke-width="${w("shoulder")}" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M60 46v62" stroke="${c("back")}" stroke-width="${w("back")}" stroke-linecap="round" stroke-dasharray="1 7"/>
    <path d="M60 46v62" stroke="${c("back")}" stroke-width="2" stroke-linecap="round"/>
    <path d="M42 108h36" stroke="${c("hip")}" stroke-width="${w("hip")}" stroke-linecap="round"/>
    <path d="M44 110l-3 46M76 110l3 46" stroke="#b9c4dc" stroke-width="5" stroke-linecap="round"/>
    <circle cx="41" cy="158" r="5" fill="${c("knee")}"/><circle cx="79" cy="158" r="5" fill="${c("knee")}"/>
    <path d="M41 162l-2 42M79 162l2 42" stroke="#b9c4dc" stroke-width="5" stroke-linecap="round"/>
    <path d="M39 206h-10M81 206h10" stroke="${c("ankle")}" stroke-width="${w("ankle")}" stroke-linecap="round"/>
  </svg>`;
}

function spineFigure(r) {
  const regions = Object.fromEntries((r.payload?.summary?.regions || []).map((g) => [g.id, g.status]));
  const col = (id) => ({ check: TONE.check, watch: TONE.watch, normal: "#7f97e8" }[regions[id]] || "#c3cbe0");
  const seg = [["neck", 14, 5], ["upper_back", 50, 7], ["lower_back", 118, 5]];
  let y0 = 0, out = "";
  for (const [id, start, n] of seg) {
    for (let i = 0; i < n; i++) {
      const y = start + i * (id === "upper_back" ? 9.6 : 12); const wdt = 16 + (start / 14) + i;
      out += `<rect x="${60 - wdt / 2}" y="${y}" width="${wdt}" height="${id === "upper_back" ? 7 : 9}" rx="3" fill="${col(id)}"/>`;
      y0 = y;
    }
  }
  return `<svg viewBox="0 0 120 220" class="fig" role="img" aria-label="Spine with the areas that have findings highlighted">
    <path d="M24 44q36-12 72 0" fill="none" stroke="${col("shoulders")}" stroke-width="5" stroke-linecap="round"/>
    ${out}
    <path d="M36 188q24 26 48 0q-6-12-24-12t-24 12z" fill="${col("pelvis")}"/>
  </svg>`;
}

// Spine reports: the spine line from behind, side bending, every spine bone, skipped steps, explanations read.
function spineDetails(p) {
  const s = p.summary || {};
  const svg = curveDiagram(s);
  const bones = bonesTable(s.bones);
  const sb = s.side_bend;
  const side = sb && (sb.left_deg != null || sb.right_deg != null)
    ? [sb.left_deg != null && `${Math.round(sb.left_deg)}° to the left`, sb.right_deg != null && `${Math.round(sb.right_deg)}° to the right`]
      .filter(Boolean).join(", ") + (sb.difference_deg != null ? ` (${Math.round(sb.difference_deg)}° difference)` : "")
    : "";
  const explained = Object.entries(p.explanations || {});
  if (!svg && !bones.length && !side && !explained.length && !(p.skipped_steps || []).length) return "";
  return `
  <div class="card rv-more">
    <div class="card-head" style="margin-bottom:10px"><div><span class="eyebrow">Spine details</span><h2>Spine line and bones</h2></div></div>
    ${svg ? `<figure class="rv-curve">${svg}<figcaption>Your spine line seen from behind. Sideways offsets are drawn ×${EXAGGERATE}
      so they are easy to see; the angles are the measured estimates.</figcaption></figure>` : ""}
    ${side ? `<p class="rv-line"><b>Side bending:</b> ${side}.</p>` : ""}
    ${bones.length ? `<details class="rv-bones"><summary>Spine bones · ${bones.length} measured</summary>
      <table><thead><tr><th>Bone</th><th>Tilt (forward or back · sideways)</th></tr></thead>
      <tbody>${bones.map((b) => `<tr><td>${esc(b.name)}</td><td>${esc(b.text)}</td></tr>`).join("")}</tbody></table>
      <p class="muted">Each bone's tilt compared with the one below it; left and right are the person's own.</p></details>` : ""}
    ${explained.length ? `<div class="rv-explained"><b>Explanations you read</b>${explained.map(([id, t]) =>
      `<p><span>${esc(REGION_NAMES[id] ?? id)}:</span> ${esc(t)}</p>`).join("")}</div>` : ""}
    ${(p.skipped_steps || []).length ? `<p class="muted">Steps skipped or unclear: ${esc(p.skipped_steps.join(", "))}.</p>` : ""}
  </div>`;
}

// Body reports: the session numbers, the coach's summary and the exercises chosen.
function bodyDetails(p) {
  const stats = p.stats || [], ex = p.exercises || [], notes = p.notes || [];
  if (!stats.length && !p.coach && !ex.length && !notes.length) return "";
  return `
  <div class="card rv-more">
    <div class="card-head" style="margin-bottom:10px"><div><span class="eyebrow">Session details</span><h2>Numbers, advice and exercises</h2></div></div>
    ${stats.length ? `<div class="rv-stats">${stats.map((x) => `<div><b>${esc(x.value)}</b><small>${esc(x.label)}</small></div>`).join("")}</div>` : ""}
    ${p.coach?.headline ? `<p class="rv-line"><b>Coach:</b> ${esc(p.coach.headline)}</p>` : ""}
    ${p.coach?.refer_text ? `<p class="rv-line">${esc(p.coach.refer_text)}</p>` : ""}
    ${ex.length ? `<div class="rv-explained"><b>Exercises suggested</b>${ex.map((e) => `<p><span>${esc(e.name)}:</span> ${esc(e.why || "")}</p>`).join("")}</div>` : ""}
    ${notes.length ? `<div class="rv-explained"><b>Summary</b>${notes.map((t) => `<p>${esc(t)}</p>`).join("")}</div>` : ""}
  </div>`;
}

/** The saved report. `actions: false` leaves out the download buttons (the printed copy). */
export function renderReport(r, { actions = true } = {}) {
  const [cls, label] = levelPill(r.level);
  const items = findings(r);
  const body = r.kind === "body";
  return `
  <div class="rv-head ${body ? "blue" : "plum"}">
    <div class="rv-txt">
      <span class="eyebrow">${body ? "Athlete · full-body skeleton" : "Non-athlete · spine skeleton"}</span>
      <h2>${esc(r.title)}</h2>
      <p>${fmtDate(r.date)}${r.sample ? " · sample data" : ""}</p>
      <span class="pill ${cls}">${label}</span>
    </div>
    <div class="rv-fig">${body ? bodyFigure(items) : spineFigure(r)}</div>
  </div>
  <div class="card">
    <div class="card-head" style="margin-bottom:10px"><div><span class="eyebrow">Findings</span><h2>${FINDINGS_TITLE}</h2></div></div>
    <div class="list">${items.map((f) => {
      const [c, l] = levelPill(f.level === "info" ? "ok" : f.level);
      return `<div class="row"><span class="grow"><b>${esc(f.text)}</b></span><span class="pill ${c}">${l}</span></div>`;
    }).join("") || `<div class="empty">${r.payload?.mode === "general"
      ? "This general check records how you moved; it does not judge it. See the summary below." : NO_FINDINGS}</div>`}</div>
    <p class="muted" style="font-size:12px;margin-top:12px">${DISCLAIMER} ${ANGLE_NOTE}</p>
  </div>
  ${body ? bodyDetails(r.payload || {}) : spineDetails(r.payload || {})}
  ${actions ? `<div class="rv-actions">
    <button class="btn soft" type="button" data-download="pdf">Download PDF</button>
    <button class="btn soft" type="button" data-download="json">Download data</button>
  </div>` : ""}`;
}

/** Hooks up the download buttons inside `root` for report `r` (person = whose report it is). */
export function wireDownloads(root, r, personName) {
  root.querySelector('[data-download="pdf"]')?.addEventListener("click", () => {
    window.open(`/app/report-print.html#${encodeURIComponent(r.id)}`, "_blank", "noopener");
  });
  root.querySelector('[data-download="json"]')?.addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(dataFile(r, personName), null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    Object.assign(document.createElement("a"), { href: url, download: `${fileName(r)}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
}
