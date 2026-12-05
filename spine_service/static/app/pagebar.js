// Adds "back to dashboard" + avatar to the header of /body/ and /scan/, and a note when a result is auto-saved.
import { me, session } from "/app/store.js";

const user = me();
const top = document.querySelector("header.top");
if (top) {
  const bar = document.createElement("div");
  bar.className = "appbar";
  bar.innerHTML = user
    ? `<a class="back" href="${user.role === "doctor" ? "/app/doctor.html" : "/app/home.html"}">← <span>Dashboard</span></a><span class="avatar" title="${user.name}">${user.short}</span>`
    : `<a class="back" href="/app/">Sign in <span>to save results</span></a>`;
  top.append(bar);
}

document.addEventListener("cuelab:saved", () => {
  const t = document.createElement("div");
  t.className = "savedtoast"; t.setAttribute("role", "status");
  t.innerHTML = `Result saved to your reports <a href="/app/reports.html">Open</a>`;
  document.body.append(t);
  setTimeout(() => t.remove(), 5000);
});

if (user && !session()?.consent) console.info("CueLab: auto-save is off for this session.");
