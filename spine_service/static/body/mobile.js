// Phone helpers shared by /body/ and /scan/: camera constraints, front/back switch,
// and a bridge to the CueLab Expo app (react-native-webview). Video never leaves the device.

const FACING_KEY = "cuelab.facing";

export const isPhone = () => matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 820;
export const inApp = () => !!window.ReactNativeWebView;

export function facing() {
  return localStorage.getItem(FACING_KEY) === "environment" ? "environment" : "user";
}

/** getUserMedia constraints: smaller frames on phones keep pose tracking smooth. */
export function cameraConstraints(face = facing()) {
  const [w, h] = isPhone() ? [640, 480] : [1280, 720];
  return { video: { width: { ideal: w }, height: { ideal: h }, facingMode: face }, audio: false };
}

/** Rear camera is not mirrored; the front one is (selfie view). */
export function applyMirror(cameraEl, face = facing()) {
  cameraEl?.classList.toggle("rear", face === "environment");
}

/**
 * Adds a "switch camera" button to a .camera element. It restarts the stream on the
 * same <video>, so the running pose loop keeps reading frames from it.
 */
export async function addFlipButton(cameraEl, video) {
  if (!cameraEl || cameraEl.querySelector(".flipcam")) return;
  applyMirror(cameraEl);
  let cams = 0;
  try { cams = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput").length; } catch { /* ignore */ }
  if (cams < 2 && !isPhone()) return;
  const btn = Object.assign(document.createElement("button"), { type: "button", className: "flipcam", textContent: "⟲ Switch camera" });
  btn.setAttribute("aria-label", "Switch between front and back camera");
  btn.addEventListener("click", async () => {
    if (!(video.srcObject instanceof MediaStream)) return; // test clip, nothing to switch
    const next = facing() === "user" ? "environment" : "user";
    btn.disabled = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia(cameraConstraints(next));
      video.srcObject.getTracks().forEach((t) => t.stop());
      video.srcObject = stream;
      await video.play();
      localStorage.setItem(FACING_KEY, next);
      applyMirror(cameraEl, next);
    } catch {
      btn.textContent = "No other camera";
    } finally {
      btn.disabled = false;
    }
  });
  cameraEl.append(btn);
}

/** Readable message for a failed getUserMedia call. */
export function cameraError(err) {
  const name = err?.name;
  if (name === "NotAllowedError") {
    return inApp() ? "Camera blocked. Allow camera access for CueLab in your phone settings, then try again."
      : "Camera blocked. Allow camera access for this page and try again.";
  }
  if (name === "NotFoundError") return "No camera found. Try the demo instead.";
  if (name === "NotReadableError") return "The camera is in use by another app. Close it and try again.";
  return `Could not start the camera (${name || err}).`;
}

import { saveResult, updateResult } from "/app/store.js";

/**
 * Sends a result to the Expo app when running inside it, and saves it to the signed-in
 * user's reports when they agreed to automatic saving at login (angles and flags only).
 * Returns the saved report's id, or null when nothing was saved.
 */
export function postToApp(type, payload) {
  let saved = null;
  try {
    saved = /-result$/.test(type) ? saveResult(type, payload) : null;
    if (saved) document.dispatchEvent(new CustomEvent("cuelab:saved", { detail: { type } }));
  } catch { /* ignore */ }
  try { window.ReactNativeWebView?.postMessage(JSON.stringify({ source: "cuelab", type, payload })); } catch { /* ignore */ }
  return saved?.id ?? null;
}

/** Adds later parts of a result (coach answer, explanation, History id) to the report postToApp saved. */
export function addToSaved(reportId, update) {
  if (!reportId) return;
  try { updateResult(reportId, update); } catch { /* ignore */ }
}
