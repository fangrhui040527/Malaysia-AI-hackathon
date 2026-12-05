// Cobalt rail + top bar shared by every signed-in /app/ page.
import { logout, session } from "./store.js";

const P = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const ICON = {
  home: P('<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>'),
  run: P('<circle cx="14" cy="4.5" r="2"/><path d="m6 21 3-6 3 2v4M8.5 11l2.5-3.5 3 1.5 2 3 3 1M11 7.5 9 13"/>'),
  spine: P('<path d="M12 2v20"/><rect x="9" y="4" width="6" height="3" rx="1.2"/><rect x="8.5" y="9" width="7" height="3" rx="1.2"/><rect x="8.5" y="14" width="7" height="3" rx="1.2"/><path d="M10 20h4"/>'),
  report: P('<path d="M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>'),
  history: P('<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1"/><path d="M3 4v4.5h4.5M12 7.5V12l3 2"/>'),
  calendar: P('<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17"/>'),
  inbox: P('<path d="M3 13h5l1.5 3h5L16 13h5"/><path d="M5.5 5h13L21 13v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-6z"/>'),
  users: P('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5M16 4.8a3.5 3.5 0 0 1 0 6.4M18.5 14.8c1.7.8 2.8 2.6 3 5.2"/>'),
  logout: P('<path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 17l5-5-5-5M15 12H3"/>'),
  lock: P('<rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>'),
  send: P('<path d="M21 3 10.5 13.5M21 3l-6.5 18-4-7.5L3 9.5z"/>'),
  check: P('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
  x: P('<path d="M6 6l12 12M18 6 6 18"/>'),
  plus: P('<path d="M12 5v14M5 12h14"/>'),
  chevron: P('<path d="m9 6 6 6-6 6"/>'),
  upload: P('<path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>'),
  camera: P('<path d="M3.5 8.5A1.5 1.5 0 0 1 5 7h2.5l1.5-2.5h6L16.5 7H19a1.5 1.5 0 0 1 1.5 1.5v10A1.5 1.5 0 0 1 19 20H5a1.5 1.5 0 0 1-1.5-1.5z"/><circle cx="12" cy="13" r="3.5"/>'),
};

const NAV = {
  user: [["home", "Home", "/app/home.html", "home"], ["reports", "My reports", "/app/reports.html", "report"], ["care", "Appointments", "/app/care.html", "calendar"],
    ["history", "History", "/history/", "history"]],
  doctor: [["doctor", "Requests", "/app/doctor.html", "inbox"], ["patients", "Shared reports", "/app/doctor.html#shared", "users"]],
};

/** Wraps the page's <main class="content"> in the app shell. */
export function mountShell(user, { page, eyebrow, title }) {
  const main = document.querySelector("main.content");
  const s = session();
  const links = NAV[user.role].map(([id, label, href, ico]) =>
    `<a href="${href}" data-nav="${id}">${ICON[ico]}<span>${label}</span></a>`).join("");
  const note = user.role === "doctor"
    ? `<b>${user.clinic}</b>Reports arrive only after you accept a request.`
    : s?.consent ? "<b>Auto-save is on</b>Results are kept after every scan. Video is never stored." : "<b>Auto-save is off</b>Sign in again and accept the terms to keep results.";
  const shell = document.createElement("div");
  shell.className = "shell";
  shell.innerHTML = `
    <aside class="rail">
      <a class="logo" href="${NAV[user.role][0][2]}" aria-label="CueLab home"><img src="/app/logo-wide.svg" alt="CueLab"></a>
      <nav aria-label="Main">${links}<a href="/app/" data-logout>${ICON.logout}<span>Sign out</span></a></nav>
      <div class="note">${note}</div>
    </aside>
    <div class="canvas">
      <header class="topbar">
        <div class="crumbs"><span class="eyebrow">${eyebrow}</span><h1>${title}</h1></div>
        <div class="who"><div class="meta"><b>${user.name}</b><small>${user.role === "doctor" ? user.title : new Date().toLocaleDateString("en-MY", { weekday: "long", day: "numeric", month: "long" })}</small></div><span class="avatar">${user.short}</span></div>
      </header>
    </div>`;
  main.replaceWith(shell);
  shell.querySelector(".canvas").append(main);
  shell.querySelector("[data-logout]").addEventListener("click", () => logout());
  // Two rail links can point at one page (doctor.html and doctor.html#shared),
  // so an exact path+hash match wins over the page's default link.
  const navLinks = [...shell.querySelectorAll("[data-nav]")];
  const markCurrent = () => {
    const here = location.pathname + location.hash;
    const cur = navLinks.find((a) => a.getAttribute("href") === here)
      ?? navLinks.find((a) => a.dataset.nav === page);
    for (const a of navLinks) {
      if (a === cur) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    }
  };
  markCurrent();
  addEventListener("hashchange", markCurrent);
}

export function toast(msg) {
  document.querySelector(".toast")?.remove();
  const t = Object.assign(document.createElement("div"), { className: "toast", textContent: msg, role: "status" });
  document.body.append(t);
  setTimeout(() => t.remove(), 2600);
}
