// History page: a profile's saved sessions, report text, similar spine scans and search by meaning.
import { api, currentProfileId, historyStatus, rememberProfile, sessionLine } from "./profiles.js";

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
};
const NAMES = {
  scoliosis: "Scoliosis", uneven_side_bend: "Uneven side bending", kyphosis: "Rounded upper back", hyperlordosis: "Deep lower-back curve",
  flat_back: "Flat lower back", forward_head: "Forward head", pelvic_tilt: "Pelvic tilt",
};
let profiles = [], profile = null, openId = null;

async function init() {
  const status = await historyStatus();
  if (!status.enabled) { $("off").hidden = false; return; }
  if (!status.text_search) $("searchNote").textContent = "Search by meaning is off: run python -m scripts.setup_embedder, then restart.";
  profiles = await api("/profiles");
  $("profile").replaceChildren(new Option(profiles.length ? "Choose a profile…" : "No profiles yet", ""),
    ...profiles.map((p) => new Option(p.name, String(p.id))));
  $("profile").onchange = () => choose(Number($("profile").value) || null);
  // /history/?session=ID (a link from My reports) opens that session under its own profile.
  const wanted = Number(new URLSearchParams(location.search).get("session")) || null;
  let target = null;
  if (wanted) target = await api(`/sessions/${wanted}`).catch(() => null);
  const remembered = profiles.find((p) => p.id === (target?.profile_id ?? currentProfileId()));
  if (remembered) { $("profile").value = String(remembered.id); await choose(remembered.id); }
  if (target && remembered) await open(target.id);
  else if (wanted) $("searchNote").textContent = "That saved session isn't in this computer's History.";
}

async function choose(id) {
  profile = profiles.find((p) => p.id === id) ?? null;
  rememberProfile(profile?.id);
  $("delete").hidden = !profile;
  $("detail").hidden = true;
  $("hits").replaceChildren();
  const meta = profile ? [profile.birth_year && `born ${profile.birth_year}`, profile.sex, profile.height_cm && `${profile.height_cm} cm`,
    `since ${profile.created_at.slice(0, 10)}`].filter(Boolean).join(" · ") : "";
  $("profileMeta").textContent = meta;
  if (!profile) { $("sessions").replaceChildren(); $("empty").hidden = true; return; }
  const sessions = await api(`/profiles/${profile.id}/sessions`);
  $("empty").hidden = sessions.length > 0;
  $("sessions").replaceChildren(...sessions.map((s) => {
    const b = el("button", { textContent: sessionLine(s), onclick: () => open(s.id) });
    b.dataset.id = s.id;
    return el("li", {}, b);
  }));
}

async function open(id) {
  openId = id;
  for (const b of $("sessions").querySelectorAll("button")) b.setAttribute("aria-current", String(Number(b.dataset.id) === id));
  const s = await api(`/sessions/${id}`);
  const box = $("detail");
  box.hidden = false;
  const parts = [el("h2", { textContent: s.kind === "spine" ? `Spine scan · ${s.created_at.slice(0, 10)}` : `Body check (${s.mode}) · ${s.created_at.slice(0, 10)}` })];
  if (s.kind === "spine") {
    parts.push(el("div", { className: "levels" }, ...Object.entries(s.conditions).map(([c, v]) =>
      el("span", { className: v.level, textContent: `${NAMES[c] ?? c}: ${v.level}${v.angle_deg != null && v.level !== "unknown" ? ` ≈${Math.round(v.angle_deg)}°` : ""}` }))));
  }
  for (const r of s.reports) {
    parts.push(el("h3", { textContent: r.kind === "coach_answer" ? "Coach answer" : "Report" }), el("pre", { className: "report", textContent: r.text }));
  }
  if (s.kind === "spine") parts.push(await ownSpine(id));
  if (s.kind === "spine") {
    const similar = el("div", { className: "row" },
      el("button", { textContent: "Similar scans (this profile)", onclick: () => showSimilar(id, "mine", list) }),
      el("button", { textContent: "Similar scans (other profiles)", onclick: () => showSimilar(id, "all", list) }));
    const list = el("ol", { className: "hits" });
    parts.push(el("h3", { textContent: "Similar spine shapes" }), similar, list);
  }
  box.replaceChildren(...parts);
}

// This scan's own Hi3D 3D spine, when one was made (approved on the scan's results screen).
let ownViewer = null;
async function ownSpine(id) {
  ownViewer?.dispose();
  ownViewer = null;
  const box = el("div", { className: "own" }, el("h3", { textContent: "Own 3D spine" }));
  const row = await api(`/sessions/${id}/personal-spine`).catch(() => null);
  if (!row || row.status === "none" || row.status === "quoted") {
    box.append(el("p", { className: "muted", textContent: "None made for this scan." }));
  } else if (row.status === "running") {
    box.append(el("p", { className: "muted", textContent: `Hi3D is still making it (${row.progress ?? 0}%).` }));
  } else if (row.status === "failed") {
    box.append(el("p", { className: "muted", textContent: row.error || "Hi3D could not make it." }));
  } else {
    const view = el("div", { className: "own-view", role: "img", ariaLabel: "This scan's own 3D spine. Drag to turn it." });
    const show = el("button", { textContent: "Show own 3D spine", onclick: async () => {
      show.remove();
      box.insertBefore(view, link);
      try {
        const { mountSpine } = await import("/scan/spine3d.js");
        if (openId !== id) return;
        ownViewer = mountSpine(view, null, { modelUrl: `/sessions/${id}/personal-spine.glb` });
        await ownViewer.ready;
      } catch (err) {
        view.replaceWith(el("p", { className: "muted", textContent: `3D view unavailable: ${err.message}` }));
      }
    } });
    const link = row.model_page_url ? el("a", { href: row.model_page_url, target: "_blank", rel: "noopener", textContent: "Open on Hi3D" })
      : el("span");
    box.append(show, link);
  }
  return box;
}

async function showSimilar(id, scope, list) {
  const rows = await api(`/sessions/${id}/similar?scope=${scope}&k=5`);
  if (id !== openId) return;
  list.replaceChildren(...(rows.length ? rows.map((r) => {
    const flagged = Object.entries(r.levels).filter(([, l]) => l === "possible" || l === "likely").map(([c, l]) => `${NAMES[c] ?? c} ${l}`);
    const text = `${r.created_at.slice(0, 10)} · ${flagged.join(", ") || "nothing flagged"} · shape distance ${r.distance.toFixed(2)}`;
    return el("li", {}, r.same_profile ? el("button", { textContent: text, onclick: () => open(r.session_id) })
      : el("span", { textContent: `Another profile · ${text}` }));
  }) : [el("li", { className: "muted", textContent: "No other spine scans to compare yet." })]));
}

$("search").onsubmit = async (e) => {
  e.preventDefault();
  const form = e.target, q = form.q.value.trim();
  if (!q) return;
  const everyone = form.everyone.checked;
  if (!everyone && !profile) { $("searchNote").textContent = "Choose a profile, or tick All profiles."; return; }
  try {
    const params = new URLSearchParams({ q, k: "8", ...(everyone ? {} : { profile_id: String(profile.id) }) });
    const hits = await api(`/search?${params}`);
    $("searchNote").textContent = hits.length ? "" : "No reports yet.";
    $("hits").replaceChildren(...hits.map((h) => {
      const mine = profile && h.profile_id === profile.id;
      const head = `${h.created_at.slice(0, 10)} · ${h.kind.replace("_", " ")} · match ${(h.score * 100).toFixed(0)}%`;
      return el("li", {}, mine ? el("button", { textContent: head, onclick: () => open(h.session_id) }) : el("strong", { textContent: `Another profile · ${head}` }),
        el("small", { textContent: h.text.split("\n").slice(0, 3).join(" ") }));
    }));
  } catch (err) {
    $("searchNote").textContent = err.message;
  }
};

$("delete").onclick = async () => {
  if (!profile || !confirm(`Delete ${profile.name} and every saved session, report and search entry? This cannot be undone.`)) return;
  const gone = await api(`/profiles/${profile.id}`, { method: "DELETE" });
  $("profileMeta").textContent = `Deleted ${gone.deleted_sessions} sessions.`;
  rememberProfile(null);
  await init();
};

init();
