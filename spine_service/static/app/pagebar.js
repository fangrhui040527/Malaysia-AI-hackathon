// Adds "back to dashboard" + avatar to the header of the scan pages (/body/, /scan/, /history/ and their 3D views),
// and a note when a result is auto-saved. Pages without a cobalt header.top get a slim one of their own.
import { me, session } from "/app/store.js";

const user = me();

const BAR_CSS = `
.cl-topbar { display: flex; align-items: center; gap: 16px; padding: 10px 20px; background: linear-gradient(160deg, #2446c9 0%, #3a63e6 55%, #6f86f0 100%);
  color: #fff; font: 500 14px Montserrat, "Segoe UI", system-ui, sans-serif; position: relative; z-index: 20; }
.cl-topbar .cl-brand { display: flex; align-items: center; gap: 10px; color: #fff; text-decoration: none; font-weight: 700; font-size: 18px; }
.cl-topbar .cl-mark { width: 30px; height: 30px; border-radius: 9px; background: #fff url("/app/logo-stacked.svg") center 38% / 150% no-repeat; }
.cl-topbar .appbar { display: flex; align-items: center; gap: 10px; margin-left: auto; }
.cl-topbar .appbar a.back { display: inline-flex; align-items: center; gap: 6px; padding: 7px 14px; border-radius: 999px; background: #fff; color: #2f56e0; font-weight: 600; font-size: 13px; text-decoration: none; white-space: nowrap; }
.cl-topbar .avatar { width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; font-weight: 700; font-size: 12px; color: #fff;
  background: linear-gradient(125deg, #7a4a86 0%, #a776b6 55%, #e6b3cf 100%); box-shadow: 0 0 0 2px rgba(255, 255, 255, .6); }
@media (max-width: 640px) { .cl-topbar .appbar a.back span { display: none; } }
@media print { .cl-topbar { display: none !important; } }`;

let top = document.querySelector("header.top");
if (!top) {
  document.head.append(Object.assign(document.createElement("style"), { textContent: BAR_CSS }));
  top = Object.assign(document.createElement("header"), { className: "cl-topbar" });
  top.innerHTML = `<a class="cl-brand" href="${user ? "/app/home.html" : "/app/"}"><span class="cl-mark" aria-hidden="true"></span>CueLab</a>`;
  document.body.prepend(top);
}
const bar = document.createElement("div");
bar.className = "appbar";
bar.innerHTML = user
  ? `<a class="back" href="${user.role === "doctor" ? "/app/doctor.html" : "/app/home.html"}">← <span>Dashboard</span></a><span class="avatar" title="${user.name}">${user.short}</span>`
  : `<a class="back" href="/app/">Sign in <span>to save results</span></a>`;
top.append(bar);

document.addEventListener("cuelab:saved", () => {
  const t = document.createElement("div");
  t.className = "savedtoast"; t.setAttribute("role", "status");
  t.innerHTML = `Result saved to your reports <a href="/app/reports.html">Open</a>`;
  document.body.append(t);
  setTimeout(() => t.remove(), 5000);
});

if (user && !session()?.consent) console.info("CueLab: auto-save is off for this session.");
