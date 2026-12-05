// User-view shell for /body/: cobalt side rail (logo + nav) and a top bar with the signed-in user.
// Pure presentation: it moves existing elements into a wrapper and never touches their ids,
// so app.js keeps working unchanged. Signed out, the page keeps its own header plus a sign-in link.
import { me, logout } from "/app/store.js";

const P = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  run: P('<circle cx="14" cy="4.5" r="2"/><path d="m6 21 3-6 3 2v4M8.5 11l2.5-3.5 3 1.5 2 3 3 1M11 7.5 9 13"/>'),
  spine: P('<path d="M12 2v20"/><rect x="9" y="4" width="6" height="3" rx="1.2"/><rect x="8.5" y="9" width="7" height="3" rx="1.2"/><rect x="8.5" y="14" width="7" height="3" rx="1.2"/><path d="M10 20h4"/>'),
  report: P('<path d="M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>'),
  calendar: P('<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17"/>'),
  logout: P('<path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 17l5-5-5-5M15 12H3"/>'),
};
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// Pages that use this shell. Each lists its screens in priority order: the first one that is
// not hidden sets the top-bar title (the last entry is the fallback, e.g. scan's live stage).
// "full" marks a camera screen: it fills the window, without the side menu or top bar.
const PAGES = {
  body: {
    href: "/body/",
    screens: [
      ["movementResults", "Body check · results", "Your results"],
      ["results", "Body check · results", "Your movement report"],
      ["live", "Body check · live", "Do the drill in front of your camera", "full"],
      ["upload", "Body check · video upload", "Upload a badminton lunge video"],
      ["start", "Body check", "General body check"],
    ],
  },
  scan: {
    href: "/scan/",
    screens: [
      ["results", "Spine scan · results", "Your posture snapshot"],
      ["uploadScreen", "Spine scan · video upload", "Upload a spine scan video"],
      ["intro", "Spine scan", "Posture scan"],
      [null, "Spine scan · live", "Hold each pose until it moves on", "full"],
    ],
  },
};
const PAGE_ID = location.pathname.startsWith("/scan") ? "scan" : "body";
const PAGE = PAGES[PAGE_ID];

const user = me();

if (user && user.role === "user") {
  // Signed-in results go to My reports, so the old "Save results to" profile picker is hidden.
  // Forget any profile picked earlier so results are not saved to it unseen (the picker falls back to guest).
  try { localStorage.removeItem("cuelab.profile"); } catch { /* private mode */ }
  document.documentElement.classList.add("bs-signed-in");

  const nav = [
    ["/body/", "Body check", "run"],
    ["/scan/", "Spine scan", "spine"],
    ["/app/reports.html", "My reports", "report"],
    ["/app/care.html", "Appointments", "calendar"],
  ].map(([href, label, ico]) =>
    `<a href="${href}"${href === PAGE.href ? ' aria-current="page"' : ""}>${ICON[ico]}<span>${label}</span></a>`).join("");

  const shell = document.createElement("div");
  shell.className = `bs-shell bs-${PAGE_ID}`;
  shell.innerHTML = `
    <aside class="bs-rail">
      <a class="logo" href="/body/" aria-label="CueLab home"><img src="/app/logo-wide.svg" alt="CueLab"></a>
      <p class="label">Menu</p>
      <nav aria-label="Main">${nav}<a href="/app/" data-logout>${ICON.logout}<span>Sign out</span></a></nav>
      <div class="note"><b><span class="dot" aria-hidden="true"></span>Video stays on this device</b>Pose tracking runs in this browser. Only joint angles and flags are sent.</div>
    </aside>
    <div class="bs-canvas">
      <header class="bs-topbar">
        <div class="crumbs"><span class="eyebrow" data-eyebrow></span><h1 data-title></h1></div>
        <div class="who">
          <div class="meta"><b>${esc(user.name)}</b><small>${new Date().toLocaleDateString("en-MY", { weekday: "long", day: "numeric", month: "long" })}</small></div>
          <span class="bs-avatar" aria-hidden="true">${esc(user.short)}</span>
        </div>
      </header>
    </div>`;

  // Move everything the page already has (header, screens, dialogs) into the canvas, in order.
  const canvas = shell.querySelector(".bs-canvas");
  const keep = [...document.body.children].filter((el) => el.tagName !== "SCRIPT");
  document.body.prepend(shell);
  canvas.append(...keep);
  shell.querySelector("[data-logout]").addEventListener("click", () => logout());

  // Keep the top-bar title in step with whichever screen app.js is showing.
  const eyebrow = shell.querySelector("[data-eyebrow]");
  const title = shell.querySelector("[data-title]");
  const screens = PAGE.screens.map(([id, e, t, full]) => [id ? document.getElementById(id) : null, e, t, full]);
  const sync = () => {
    const [, e, t, full] = screens.find(([el]) => !el || !el.hidden) ?? screens.at(-1);
    eyebrow.textContent = e; title.textContent = t;
    shell.classList.toggle("bs-full", full === "full");
  };
  sync();
  const mo = new MutationObserver(sync);
  for (const [s] of screens) if (s) mo.observe(s, { attributes: true, attributeFilter: ["hidden"] });
} else {
  const top = document.querySelector("header.top");
  if (top) {
    const a = Object.assign(document.createElement("a"), { className: "bs-signin", href: "/app/", textContent: "Sign in to save results" });
    top.append(a);
  }
}

// Spine scan has no cancel of its own: reloading the page stops the camera and returns to setup.
document.getElementById("scanCancel")?.addEventListener("click", () => location.assign("/scan/"));

document.addEventListener("cuelab:saved", () => {
  const t = document.createElement("div");
  t.className = "bs-toast"; t.setAttribute("role", "status");
  t.innerHTML = `Result saved to your reports <a href="/app/reports.html">Open</a>`;
  document.body.append(t);
  setTimeout(() => t.remove(), 5000);
});
