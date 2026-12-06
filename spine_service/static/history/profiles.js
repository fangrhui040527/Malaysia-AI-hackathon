// Profile picker and history API shared by /scan/, /body/ and /history/. The data lives in the local service
// (SQLite + FAISS); this browser only remembers which profile was picked last. Pure helpers are unit-tested
// with `node --test tests/js/profiles.test.mjs`.

import { CONDITION_TITLES, findingCount, levelLabel } from "../app/wording.js";

const KEY = "cuelab.profile";

export function currentProfileId() {
  try {
    const v = Number(localStorage.getItem(KEY));
    return Number.isInteger(v) && v > 0 ? v : null;
  } catch { return null; }
}

export function rememberProfile(id) {
  try { if (id) localStorage.setItem(KEY, String(id)); else localStorage.removeItem(KEY); } catch { /* private mode */ }
}

export async function api(path, { method = "GET", body } = {}) {
  const r = await fetch(path, {
    method, headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(typeof data.detail === "string" ? data.detail : `HTTP ${r.status}`), { status: r.status });
  return data;
}

export async function historyStatus() {
  try { return await api("/history/status"); } catch { return { enabled: false }; }
}

/** One line per saved session, for lists. */
export function sessionLine(s) {
  const day = s.created_at.slice(0, 10);
  if (s.kind === "body") return `${day} · Body check (${s.mode}) · ${findingCount(s.flags ?? 0)}`;
  const found = Object.entries(s.levels ?? {})
    .filter(([, level]) => level === "possible" || level === "likely")
    .map(([id, level]) => `${CONDITION_TITLES[id] ?? id}: ${levelLabel(level).toLowerCase()}`);
  return `${day} · Spine scan · ${found.join("; ") || "no findings"}`;
}

/** Fields for POST /profiles from the new-profile form values; blanks become null. */
export function profileFields({ name = "", birthYear = "", sex = "", height = "" }) {
  const num = (v) => (String(v).trim() === "" ? null : Number(v));
  return { name: String(name).trim(), birth_year: num(birthYear), sex: sex || null, height_cm: num(height) };
}

/**
 * "Save results to: [profile]" picker. Hidden when the service has no history storage.
 * Returns { profile() } (the chosen profile or null = don't save), or null when hidden.
 */
export async function mountPicker(el, { onChange = () => {} } = {}) {
  const status = await historyStatus();
  if (!status.enabled) { el.hidden = true; return null; }
  let profiles = await api("/profiles").catch(() => []);
  let chosen = profiles.find((p) => p.id === currentProfileId()) ?? null;
  el.hidden = false;
  el.classList.add("profile-picker");
  el.innerHTML = `
    <label class="pp-row">Save results to
      <select class="pp-select" aria-label="Profile to save results to"></select>
    </label>
    <a class="pp-link" href="/app/reports.html">History</a>
    <form class="pp-new" hidden>
      <input name="name" required maxlength="60" placeholder="Name" aria-label="Name">
      <input name="birthYear" type="number" min="1900" max="2100" placeholder="Birth year (optional)" aria-label="Birth year">
      <select name="sex" aria-label="Sex"><option value="">Sex (optional)</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option></select>
      <input name="height" type="number" min="40" max="260" step="0.5" placeholder="Height cm (optional)" aria-label="Height in cm">
      <button type="submit">Create</button><button type="button" class="pp-cancel">Cancel</button>
    </form>
    <p class="pp-msg" role="status"></p>`;
  const select = el.querySelector(".pp-select"), form = el.querySelector(".pp-new"), msg = el.querySelector(".pp-msg");
  const fill = () => {
    select.replaceChildren(new Option("Don't save (guest)", ""), ...profiles.map((p) => new Option(p.name, String(p.id))),
      new Option("+ New profile…", "new"));
    select.value = chosen ? String(chosen.id) : "";
    msg.textContent = chosen ? "Results are saved on this computer only." : "";
  };
  const pick = (p) => { chosen = p; rememberProfile(p?.id); fill(); onChange(p); };
  select.onchange = () => {
    if (select.value === "new") { form.hidden = false; form.name.focus(); return; }
    pick(profiles.find((p) => String(p.id) === select.value) ?? null);
  };
  el.querySelector(".pp-cancel").onclick = () => { form.hidden = true; fill(); };
  form.onsubmit = async (e) => {
    e.preventDefault();
    try {
      const p = await api("/profiles", { method: "POST", body: profileFields(Object.fromEntries(new FormData(form))) });
      profiles = [...profiles, p].sort((a, b) => a.name.localeCompare(b.name));
      form.reset(); form.hidden = true;
      pick(p);
    } catch (err) {
      msg.textContent = `Could not create the profile: ${err.message}`;
    }
  };
  fill();
  onChange(chosen);
  return { profile: () => chosen };
}
