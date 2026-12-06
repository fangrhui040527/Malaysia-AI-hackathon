// The "Save to My reports" button on the spine scan and body check results. Results are kept only when the
// person presses it. `payload()` is read at the moment of saving, so anything opened since (explanations,
// coach advice) is included. Pressing it again for the same result keeps one report.
import { cannotSave, saveResult } from "./store.js";

export function mountSave(button, status, { type, key, payload }) {
  if (!button) return;
  button.disabled = false;
  status.replaceChildren();
  const reason = cannotSave(payload());
  button.hidden = reason === "not-allowed" || reason === "nothing-to-save";
  if (reason === "signed-out") {
    button.textContent = "Sign in to save";
    button.onclick = () => location.assign("/app/");
    return;
  }
  button.textContent = "Save to My reports";
  button.onclick = () => {
    let saved;
    try {
      saved = saveResult(type, payload(), key);
    } catch {
      status.textContent = "Couldn't save: this browser's storage is full. Delete older reports in My reports and try again.";
      return;
    }
    if (!saved) { status.textContent = "Couldn't save this result."; return; }
    button.textContent = "Saved ✓";
    button.disabled = true;
    status.replaceChildren(saved.already ? "Already in My reports. " : "Saved to My reports. ",
      Object.assign(document.createElement("a"), { href: `/app/reports.html#${saved.id}`, textContent: "Open it" }));
    if (!saved.already) document.dispatchEvent(new CustomEvent("cuelab:saved", { detail: { id: saved.id } }));
  };
}
