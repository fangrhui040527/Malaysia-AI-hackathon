// Read-only view of a saved report: used by "My reports" and the doctor's inbox.
// renderReport(r) returns the markup; wireReport(root, r) then adds the 3D views, AI explanations and the
// own 3D spine. A saved report holds angles, flags and text only: never video, frames or landmarks.
import { findings, fmtDate, levelPill, esc, updateResult } from "./store.js";
import { conditionView } from "../scan/conditions.js";
import { curveDiagram, EXAGGERATE } from "../scan/curve-diagram.js";
import { REGION_NAMES, statusCopy } from "../scan/protocol.js";
import { areaSummary, movementTable } from "../body/movement.js";

const TONE = { check: "#c8443d", watch: "#d1912a", ok: "#2f56e0" };
const METRIC_NAMES = {
  forward_deg: "forward lean", kyphosis_deg: "upper curve", lordosis_deg: "lower curve",
  lateral_deg: "side bend", tilt_deg: "tilt", obliquity_deg: "level", height_diff_deg: "height difference",
};
const TONE_PILL = { normal: "ok", watch: "watch", check: "check", unknown: null };
const REPLAY_NOTE = "Movement replays play only on the results screen right after the check. CueLab never stores "
  + "video, camera frames or body landmarks, so a saved report keeps the angles and findings, not the replay.";

const PARTS = [ // body regions matched from flag titles
  ["neck", /neck|head/], ["shoulder", /shoulder|arm|elbow|wrist/], ["back", /back|trunk|spine|torso|lean/],
  ["hip", /hip|pelvi/], ["knee", /knee|valgus|cave/], ["ankle", /ankle|foot|heel|landing/],
];

function bodyFigure(items) {
  const hit = {};
  for (const f of items) for (const [part, re] of PARTS) if (re.test(f.text.toLowerCase()) && hit[part] !== "check") hit[part] = f.level;
  const c = (p) => (hit[p] ? TONE[hit[p]] : "#b9c4dc");
  const w = (p) => (hit[p] ? 7 : 5);
  return `<svg viewBox="0 0 120 220" class="fig" role="img" aria-label="Full-body skeleton with flagged areas">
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
  let out = "";
  for (const [id, start, n] of seg) {
    for (let i = 0; i < n; i++) {
      const y = start + i * (id === "upper_back" ? 9.6 : 12); const wdt = 16 + (start / 14) + i;
      out += `<rect x="${60 - wdt / 2}" y="${y}" width="${wdt}" height="${id === "upper_back" ? 7 : 9}" rx="3" fill="${col(id)}"/>`;
    }
  }
  return `<svg viewBox="0 0 120 220" class="fig" role="img" aria-label="Spine with flagged regions">
    <path d="M24 44q36-12 72 0" fill="none" stroke="${col("shoulders")}" stroke-width="5" stroke-linecap="round"/>
    ${out}
    <path d="M36 188q24 26 48 0q-6-12-24-12t-24 12z" fill="${col("pelvis")}"/>
  </svg>`;
}

const pill = (level, text) => {
  const [c, l] = levelPill(level === "info" ? "ok" : level);
  return `<span class="pill ${c}">${esc(text ?? l)}</span>`;
};
const card = (eyebrow, title, body, extra = "") =>
  `<div class="card rv-card"${extra}><div class="card-head"><div><span class="eyebrow">${esc(eyebrow)}</span><h2>${esc(title)}</h2></div></div>${body}</div>`;
const deg = (v) => (Number.isFinite(v) ? `${Math.round(v)}°` : "—");

/** Which of the three report kinds this is: "spine", "general" (free movement) or "guided" (sport or posture drills). */
export function reportType(r) {
  if (r.kind !== "body") return "spine";
  return r.payload?.mode === "general" ? "general" : "guided";
}

const HEADS = {
  spine: ["Spine scan", "What the scan flagged", "Nothing flagged. Posture was within the usual range."],
  general: ["Full body · free movement", "Moments worth a look", "Nothing highlighted in this check. The angle ranges are below."],
  guided: ["Full body · guided drills", "What the check flagged", "Nothing flagged. Movement was within the usual range."],
};

export function renderReport(r) {
  const [cls, label] = levelPill(r.level);
  const items = findings(r);
  const type = reportType(r);
  const [eyebrow, flaggedTitle, emptyText] = HEADS[type];
  const p = r.payload || {};
  const list = type === "guided" && p.flags?.length
    ? p.flags.filter((f) => f.level !== "info").map((f) => `<div class="row"><span class="grow"><b>${esc(f.title)}${f.side ? ` (${esc(f.side)})` : ""}</b>
        <small>${Number.isFinite(f.value) ? `${esc(String(Math.round(f.value * 10) / 10))}${esc(f.unit ?? "")} · ` : ""}${f.count != null ? `${f.count} of ${f.outOf} reps` : ""}</small></span>${pill(f.level)}</div>`).join("")
    : items.map((f) => `<div class="row"><span class="grow"><b class="cap">${esc(f.text)}</b></span>${pill(f.level)}</div>`).join("");
  const head = `
  <div class="rv-head ${r.kind === "body" ? "blue" : "plum"}">
    <div class="rv-txt">
      <span class="eyebrow">${esc(eyebrow)}</span>
      <h2>${esc(r.title)}</h2>
      <p>${fmtDate(r.date)}${r.sample ? " · sample data" : ""}${p.stats ? ` · ${p.stats.drills} drill${p.stats.drills === 1 ? "" : "s"}, ${p.stats.reps} reps` : ""}</p>
      <span class="pill ${cls}">${label}</span>
    </div>
    <div class="rv-fig">${r.kind === "body" ? bodyFigure(items) : spineFigure(r)}</div>
  </div>
  ${card("Findings", flaggedTitle, `<div class="list">${list || `<div class="empty">${emptyText}</div>`}</div>
    <p class="muted rv-fine">Camera estimate, not a diagnosis. Angles are accurate to about ±8°.</p>`)}`;
  const body = type === "spine" ? spineDetails(r) : type === "general" ? generalDetails(p) : guidedDetails(p);
  return head + body + historyLink(r);
}

// ---------- spine scan ----------
function spineDetails(r) {
  const p = r.payload || {};
  const s = p.summary;
  if (!s) return "";
  const out = [];
  const conds = s.conditions ?? [];
  const flagged = conds.filter((c) => c.level === "possible" || c.level === "likely");
  const rest = conds.filter((c) => !flagged.includes(c));
  if (conds.length) {
    const cards = flagged.map((c) => {
      const v = conditionView(c);
      const curves = (c.curves ?? []).map((k) => `<li>Curve bulging to your ${esc(k.direction)} in the ${esc(String(k.apex).replace(/_/g, " "))}, ≈ ${Math.round(k.angle_deg)}°</li>`).join("");
      return `<article class="rv-cond ${v.tone}">
        <div class="rv-cond-head"><h3>${esc(v.title)}</h3>${pill(TONE_PILL[v.tone] ?? "ok", v.chip)}</div>
        ${v.angle ? `<strong class="rv-angle">${esc(v.angle)}</strong>` : ""}
        <p>${esc(v.line)}</p>
        ${curves || v.evidence.length ? `<ul>${curves}${v.evidence.map((e) => `<li>${esc(e)}</li>`).join("")}</ul>` : ""}
        <small class="muted">${esc(v.footer)}</small></article>`;
    }).join("");
    const others = rest.map((c) => {
      const v = conditionView(c);
      return `<span class="rv-chip ${v.tone}">${esc(v.title)}: ${esc(v.chip)}${v.angle && c.level !== "unknown" ? ` ${esc(v.angle)}` : ""}</span>`;
    }).join("");
    out.push(card("Named conditions", "Spine conditions screened",
      `${cards || `<p class="muted">None of the screened conditions showed up as possible or likely.</p>`}${others ? `<div class="rv-chips">${others}</div>` : ""}`));
  }
  const svg = curveDiagram(s);
  if (svg) {
    out.push(card("Seen from behind", "Spine line and curve angle", `<figure class="curve-diagram rv-curve">${svg}
      <figcaption class="muted">Sideways offsets drawn ×${EXAGGERATE} so they are easy to see; the angle is the measured estimate. Lines across the spine mark the most tilted sections of each curve.</figcaption></figure>`));
  }
  const facts = [];
  if (s.side_bend) {
    const b = s.side_bend;
    facts.push(`<div><small>Side bend left</small><b>${deg(b.left_deg)}</b></div>`, `<div><small>Side bend right</small><b>${deg(b.right_deg)}</b></div>`);
    if (b.difference_deg != null) facts.push(`<div><small>Left/right difference</small><b>${deg(b.difference_deg)}</b></div>`);
  } else if (Number.isFinite(s.side_bend_deg)) {
    facts.push(`<div><small>Side bend</small><b>${deg(s.side_bend_deg)}</b></div>`);
  }
  // + = the person's right side higher (rib-hump estimate).
  if (Number.isFinite(s.trunk_rotation_deg)) facts.push(`<div><small>Trunk rotation</small><b>${deg(Math.abs(s.trunk_rotation_deg))}${Math.round(s.trunk_rotation_deg) ? `, ${s.trunk_rotation_deg > 0 ? "right" : "left"} side higher` : ""}</b></div>`);
  const explained = p.explanations ?? {};
  const canExplain = s.quality?.ok;
  const regions = (s.regions ?? []).map((g) => {
    const copy = statusCopy(g.status);
    const angles = Object.entries(g.angles ?? {}).map(([k, v]) => `${METRIC_NAMES[k] ?? k} ${Number(v).toFixed(1)}°`).join(" · ");
    const flaggedRegion = g.status === "watch" || g.status === "check";
    const why = explained[g.id]
      ? `<p class="rv-explain">${esc(explained[g.id])}</p>`
      : flaggedRegion && canExplain && Object.keys(g.angles ?? {}).length
        ? `<button type="button" class="btn sm soft" data-explain="${esc(g.id)}">Explain this finding</button><p class="rv-explain" hidden></p>` : "";
    return `<div class="rv-region"><div class="rv-cond-head"><b>${esc(REGION_NAMES[g.id] ?? g.id)}</b>${pill(TONE_PILL[g.status] ?? "ok", copy.label)}</div>
      ${angles ? `<small class="muted">${esc(angles)}</small>` : ""}${why}</div>`;
  }).join("");
  out.push(card("Measurements", "Angles by region", `${facts.length ? `<div class="facts rv-facts">${facts.join("")}</div>` : ""}<div class="rv-regions">${regions}</div>`));
  out.push(card("3D", "Your spine in 3D", `<div class="rv-3d" data-view="spine" hidden role="img" aria-label="3D model of the spine. Drag to turn it."></div>
    <p class="muted rv-caption"></p><div class="rv-actions"><button type="button" class="btn sm primary" data-show="spine">Show 3D spine</button></div>`));
  out.push(card("Hi3D", "Your own 3D spine", p.historyId
    ? `<div data-personal></div>`
    : `<p class="muted">Pick a profile on the scan's start screen before scanning. The scan is then saved to History and you can make your own 3D spine from it here.</p>`));
  return out.join("");
}

// ---------- general body check ----------
function generalDetails(p) {
  const out = [];
  const lines = [p.highlight, p.position].filter(Boolean).map((t) => `<p>${esc(t)}</p>`);
  if (p.partial) lines.push(`<p class="rv-warn">Tracking was limited at ${(p.partial.t / 1000).toFixed(1)} s. ${esc(p.partial.issue)}. The analysis may miss part of the movement.</p>`);
  if (p.hands) lines.push(`<p class="muted">Hand tracking: ${p.hands === "tracked" ? "on, hand points were used" : "unavailable, only body points were used"}.</p>`);
  if (lines.length) out.push(card("Summary", "Movement summary", `<div class="rv-text">${lines.join("")}</div>`));
  if (p.review) out.push(card("Review", "Areas to be aware of", `<div class="rv-areas">${areaSummary({ areas: p.review.areas ?? [], limited: p.review.limited ?? [] })}</div>`));
  if (p.ranges) out.push(card("Angles", "Estimated 3D angle ranges", `<p class="muted rv-fine">Each bar runs from 0° to 180°. A range needs at least one second of tracking.</p>${movementTable(p.ranges, true)}`));
  out.push(card("Replay", "Movement replay", `<p class="muted">${REPLAY_NOTE}</p>`));
  return out.join("");
}

// ---------- guided (sport / posture) check ----------
function guidedDetails(p) {
  const out = [];
  out.push(card("3D", "Bones under strain", `<div class="rv-3d" data-view="skeleton" hidden role="img" aria-label="3D skeleton with the flagged bones highlighted. Drag to turn it."></div>
    <p class="muted rv-caption">${p.bones?.length ? `Highlighted: ${esc(p.bones.map((b) => b.label).filter(Boolean).slice(0, 4).join(", "))}` : "No bones were flagged in this check."}</p>
    <div class="rv-actions"><button type="button" class="btn sm primary" data-show="skeleton">Show 3D skeleton</button></div>`));
  const c = p.coach;
  if (c) {
    const list = (xs) => (xs?.length ? `<ul>${xs.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : `<p class="muted">Nothing to add.</p>`);
    const outlook = c.outlook ? `<div class="rv-outlook"><div><h3>If nothing changes</h3>${list(c.outlook.keep)}</div><div><h3>With the exercises</h3>${list(c.outlook.fix)}</div></div>
      ${c.outlook.caveat ? `<p class="muted rv-fine">${esc(c.outlook.caveat)}</p>` : ""}` : "";
    out.push(card(c.source === "claude" ? "Coach · Claude" : "Coach · offline", c.headline || "Coach's advice",
      `${c.refer_text ? `<p class="${c.red_flag ? "rv-warn" : "rv-note"}">${esc(c.refer_text)}</p>` : ""}
       ${outlook ? `<h3 class="rv-sub">What usually happens over a year</h3>${outlook}` : ""}
       ${(c.bones ?? []).length ? `<h3 class="rv-sub">Why these bones</h3><ul>${c.bones.map((b) => `<li><b>${esc(String(b.bone).replace(/_/g, " "))}</b>: ${esc(b.why)}</li>`).join("")}</ul>` : ""}`));
    if (!c.red_flag) {
      out.push(card("Exercises", "Exercises that help", c.exercises?.length ? `<div class="rv-ex">${c.exercises.map((e) => `<article>
        <div class="rv-cond-head"><h3>${esc(e.name)}</h3><span class="pill plain">${esc(e.dose)}</span></div>
        ${e.why ? `<p>${esc(e.why)}</p>` : ""}${e.steps?.length ? `<ol>${e.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>` : ""}</article>`).join("")}</div>`
        : `<p class="muted">No corrective exercises were suggested for this check.</p>`));
    }
  } else {
    out.push(card("Coach", "Coach's advice", `<p class="muted">The coach's advice and exercises weren't saved with this report. Reports saved from now on keep them.</p>`));
  }
  out.push(card("Replay", "Worst-rep replay", `<p class="muted">${REPLAY_NOTE}</p>`));
  return out.join("");
}

function historyLink(r) {
  const id = r.payload?.historyId;
  return id ? `<p class="muted rv-fine">Also saved on this computer in <a href="/history/?session=${encodeURIComponent(id)}">History</a>, with similar past scans and search.</p>` : "";
}

/**
 * Adds the interactive parts after renderReport's markup is in `root`. `canMake` lets the patient ask Hi3D for
 * their own 3D spine. Returns a function that frees the 3D views; call it before showing another report.
 */
export function wireReport(root, r, { canMake = false } = {}) {
  const cleanups = [];
  const p = r.payload || {};
  for (const b of root.querySelectorAll("[data-show]")) {
    b.addEventListener("click", async () => {
      const kind = b.dataset.show, view = root.querySelector(`[data-view="${kind}"]`), caption = view.nextElementSibling;
      b.disabled = true;
      view.hidden = false;
      caption.textContent = `Loading 3D ${kind}…`;
      try {
        if (kind === "spine") {
          const { mountSpine, spineCaption } = await import("../scan/spine3d.js");
          const v = mountSpine(view, p.summary);
          cleanups.push(() => v.dispose());
          caption.textContent = spineCaption(await v.ready);
        } else {
          const { mountSkeleton } = await import("../body/skeleton3d.js");
          const v = mountSkeleton(view);
          cleanups.push(() => v.dispose());
          await v.ready;
          v.setHighlights(p.bones ?? []);
          caption.textContent = p.bones?.length ? `Drag to turn. Highlighted: ${p.bones.map((x) => x.label).filter(Boolean).slice(0, 4).join(", ")}` : "Drag to turn. No bones were flagged in this check.";
        }
        b.remove();
      } catch (err) {
        view.hidden = true;
        b.disabled = false;
        caption.textContent = `3D view unavailable: ${err.message}`;
      }
    });
  }
  for (const b of root.querySelectorAll("[data-explain]")) {
    b.addEventListener("click", async () => {
      const id = b.dataset.explain, out = b.nextElementSibling, s = p.summary;
      const region = s.regions.find((g) => g.id === id);
      b.disabled = true;
      out.hidden = false;
      out.textContent = "Reading this finding…";
      let text;
      try {
        const res = await fetch("/coach/scan-explanation", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({
          region: id, status: region.status, angles: region.angles, quality_ok: !!s.quality?.ok,
          incomplete_scan: s.quality?.issues?.includes("incomplete_scan") ?? false,
        }) });
        const data = await res.json();
        if (!res.ok || typeof data.explanation !== "string" || !data.explanation.trim()) throw new Error("no explanation");
        text = data.explanation;
        updateResult(r.id, (x) => ({ ...x, explanations: { ...(x.explanations ?? {}), [id]: text } }));
      } catch {
        text = "The scan flagged this area because a measurement on this card fell outside its typical range.";
      }
      out.textContent = text;
      b.remove();
    });
  }
  const own = root.querySelector("[data-personal]");
  if (own && p.historyId) {
    import("./personal-spine.js").then(({ mountPersonal }) => {
      if (!own.isConnected) return;
      const m = mountPersonal(own, { sessionId: p.historyId, summary: p.summary, canMake });
      cleanups.push(() => m.dispose());
    }).catch(() => { own.textContent = "Own 3D spine unavailable in this browser."; });
  }
  return () => { for (const f of cleanups.splice(0)) try { f(); } catch { /* already gone */ } };
}
