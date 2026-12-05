// A saved spine scan's own Hi3D 3D spine, inside the dashboard: see it when it is ready, follow it while
// Hi3D makes it, or (for the patient) ask the free price and approve it, the same steps as the scan's results
// screen. Points are spent only after "Approve". Needs the scan's History session (a profile was picked).
import { api } from "../history/profiles.js";

const OWN_CAPTION = "Drag to turn. Your own 3D spine, made by Hi3D from your scan's angles. A picture to explain "
  + "your results, not a measurement: Hi3D may smooth the curve.";

const el = (tag, props = {}, ...kids) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
};

/** Where Hi3D's login should come back to, so the person lands on the same report. */
export function hi3dConnectUrl(next = location.pathname + location.hash) {
  try { sessionStorage.setItem("cuelab.hi3dReturn", next); } catch { /* private mode */ }
  return `/hi3d/connect?next=${encodeURIComponent(location.pathname)}`;
}

/** After the Hi3D login comes back (?hi3d=connected), reopen the report the person was on. */
export function restoreAfterHi3d() {
  const params = new URLSearchParams(location.search);
  if (!params.has("hi3d")) return null;
  const result = params.get("hi3d");
  let back = null;
  try { back = sessionStorage.getItem("cuelab.hi3dReturn"); sessionStorage.removeItem("cuelab.hi3dReturn"); } catch { /* ignore */ }
  const hash = back?.includes("#") ? back.slice(back.indexOf("#")) : location.hash;
  history.replaceState(null, "", location.pathname + hash);
  return result;
}

/**
 * Fills `box` for History session `sessionId`. `canMake` (the patient) may ask the price and approve.
 * Returns { dispose() } to stop polling and free the 3D view.
 */
export function mountPersonal(box, { sessionId, summary, canMake = false }) {
  let viewer = null, alive = true;
  const text = el("p", { className: "muted" });
  const actions = el("div", { className: "rv-actions" });
  const view = el("div", { className: "rv-3d", role: "img", ariaLabel: "3D spine. Drag to turn it." });
  view.hidden = true;
  box.replaceChildren(text, view, actions);
  const say = (t) => { text.textContent = t; };
  const button = (label, onclick, cls = "btn sm") => el("button", { type: "button", className: cls, textContent: label, onclick });

  async function show(modelUrl, poseFrom = null) {
    viewer?.dispose();
    view.hidden = false;
    const { mountSpine } = await import("../scan/spine3d.js");
    if (!alive) return null;
    viewer = mountSpine(view, poseFrom, { modelUrl });
    return viewer.ready;
  }

  async function load() {
    actions.replaceChildren();
    let row;
    try { row = await api(`/sessions/${sessionId}/personal-spine`); } catch (err) {
      say(err.status === 503 ? "Own 3D spines are off in this CueLab service." : `Own 3D spine unavailable: ${err.message}`);
      return;
    }
    if (!alive) return;
    if (row.status === "ready") {
      say("Your own 3D spine is ready.");
      actions.append(button("Show own 3D spine", async (e) => {
        e.target.remove();
        try { await show(`/sessions/${sessionId}/personal-spine.glb`); say(OWN_CAPTION); } catch (err) { say(`3D view unavailable: ${err.message}`); }
      }, "btn sm primary"));
      if (row.model_page_url) actions.append(el("a", { className: "btn sm ghost", href: row.model_page_url, target: "_blank", rel: "noopener", textContent: "Open on Hi3D" }));
      return;
    }
    if (row.status === "running") {
      say(`Hi3D is making your own 3D spine… ${row.progress ?? 0}%. This page updates by itself.`);
      setTimeout(() => alive && load(), 5000);
      return;
    }
    if (row.status === "failed") say(row.error || "Hi3D could not make the 3D spine for this scan.");
    else say(canMake ? "No own 3D spine for this scan yet." : "No own 3D spine was made for this scan.");
    if (!canMake) return;
    if (!row.hi3d_connected) {
      say(`${text.textContent} Connect Hi3D to make one from this scan's angles.`);
      actions.append(el("a", { className: "btn sm primary", href: hi3dConnectUrl(), textContent: "Connect Hi3D" }));
      return;
    }
    actions.append(button("Ask Hi3D the price (free)", () => quote(), "btn sm primary"));
  }

  async function quote() {
    actions.replaceChildren();
    say("Posing the standard spine from your scan…");
    let info;
    try { info = await show(null, summary); } catch (err) { say(`3D view unavailable: ${err.message}`); return; }
    if (!alive) return;
    if (!info?.poseable) { say("Your own 3D spine needs posture angles from the scan; this scan has none."); return; }
    say("Asking Hi3D for the price… (asking is free)");
    let q;
    try {
      const images = viewer.snapshots().map((url) => url.split(",")[1]);
      q = await api(`/sessions/${sessionId}/personal-spine/quote`, { method: "POST", body: { images } });
    } catch (err) { say(`Couldn't get a price from Hi3D: ${err.message}`); return; }
    if (!alive) return;
    if (!q.can_submit) { say(`Your own 3D spine costs ${q.points} Hi3D points, but your account has ${q.available_points}.`); return; }
    say(`Make your own 3D spine from this scan: ${q.points} Hi3D points (you have ${q.available_points}). It takes Hi3D a few minutes.`);
    const yes = button(`Approve ${q.points} points`, async () => {
      yes.disabled = true;
      try {
        await api(`/sessions/${sessionId}/personal-spine/approve`, { method: "POST", body: { quote_id: q.quote_id } });
      } catch (err) { yes.disabled = false; say(`Hi3D didn't start: ${err.message}`); return; }
      viewer?.dispose(); viewer = null; view.hidden = true;
      load();
    }, "btn sm primary");
    actions.append(yes, button("Not now", () => { actions.replaceChildren(); say("No own 3D spine for this scan. Nothing was charged."); }));
  }

  load();
  return { dispose() { alive = false; viewer?.dispose(); viewer = null; } };
}
