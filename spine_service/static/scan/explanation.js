import { api } from "../history/profiles.js";
import { REGION_NAMES } from "./protocol.js";

/** `onExplained(text)` gets each real explanation, so the saved report can keep it. */
export function addExplanation(card, region, quality, onExplained = () => {}) {
  if (!quality?.ok || !["watch", "check"].includes(region.status) || !Object.keys(region.angles).length) return;

  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "ghost explain";
  toggle.textContent = "Explain this finding";
  toggle.setAttribute("aria-label", `Explain this finding for ${REGION_NAMES[region.id]}`);
  toggle.setAttribute("aria-expanded", "false");
  const panel = document.createElement("p");
  panel.id = `explanation-${region.id}`;
  panel.setAttribute("role", "status");
  panel.hidden = true;
  toggle.setAttribute("aria-controls", panel.id);
  card.append(toggle, panel);

  // A new scan creates new cards. Reopening one card reuses its pending or completed request.
  let explanation;
  toggle.addEventListener("click", async () => {
    panel.hidden = !panel.hidden;
    toggle.setAttribute("aria-expanded", String(!panel.hidden));
    if (panel.hidden) return;
    panel.textContent = "Reading this finding…";
    explanation ??= api("/coach/scan-explanation", { method: "POST", body: {
      region: region.id, status: region.status, angles: region.angles, quality_ok: quality.ok,
      incomplete_scan: quality.issues?.includes("incomplete_scan") ?? false,
    } }).then(result => {
      if (typeof result.explanation !== "string" || !result.explanation.trim()) throw new Error("Empty explanation");
      onExplained(result.explanation);
      return result.explanation;
    }).catch(() => "The scan flagged this area because a measurement on this card fell outside its typical range.");
    panel.textContent = await explanation;
  });
}
