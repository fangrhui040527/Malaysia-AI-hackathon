// Before/after share card (canvas PNG) and the on-device history it compares against.
// History holds flag numbers only (no video, no landmarks) in this browser's localStorage.
import { LEVELS, MODES } from "./contract.js";

const KEY = "cuelab.body.history.v1";
const MAX = 30;

export function loadHistory() {
  try { return JSON.parse(localStorage.getItem(KEY) ?? "[]"); } catch { return []; }
}

/** Saves one session summary. Returns the previous entry for the same mode, if any. */
export function saveHistory(entry) {
  const all = loadHistory();
  const prev = [...all].reverse().find((e) => e.mode === entry.mode) ?? null;
  all.push(entry);
  try { localStorage.setItem(KEY, JSON.stringify(all.slice(-MAX))); } catch { /* storage full or blocked */ }
  return prev;
}

export function clearHistory() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}

/** Summary stored per session: what the share card and a later re-test compare. */
export function summarize(mode, flags, when = new Date()) {
  return {
    mode, date: when.toISOString(),
    flags: flags.map((f) => ({ rule: f.rule, side: f.side ?? null, level: f.level, title: f.title, value: f.value, unit: f.unit ?? "", count: f.count, outOf: f.outOf })),
  };
}

/** Pairs today's findings with the last session's: [{ rule, title, before, after, better }]. */
export function compare(prev, now) {
  if (!prev || prev.coverage?.limited || now.coverage?.limited) return [];
  const key = (f) => `${f.rule}|${f.side ?? ""}`;
  const before = new Map(prev.flags.map((f) => [key(f), f]));
  const rows = [];
  for (const f of now.flags) {
    const b = before.get(key(f));
    rows.push({ rule: f.rule, title: f.title, before: b ?? null, after: f, better: b ? f.count / f.outOf < b.count / b.outOf : null });
    before.delete(key(f));
  }
  for (const b of before.values()) rows.push({ rule: b.rule, title: b.title, before: b, after: null, better: true });
  return rows;
}

const fmt = (f) => `${round(f.value)}${f.unit ?? ""} · ${f.count} of ${f.outOf} repetitions`;
const round = (v) => (Math.abs(v) < 2 ? Math.round(v * 100) / 100 : Math.round(v));

function wrap(ctx, text, x, y, maxW, lineH, maxLines = 3) {
  const words = String(text).split(/\s+/);
  let line = "", lines = 0;
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, y);
      y += lineH; line = w; lines++;
      if (lines >= maxLines - 1) { line = words.slice(words.indexOf(w)).join(" "); break; }
    } else line = test;
  }
  if (ctx.measureText(line).width > maxW) {
    while (line.length > 1 && ctx.measureText(line + "…").width > maxW) line = line.slice(0, -1);
    line += "…";
  }
  ctx.fillText(line, x, y);
  return y + lineH;
}

/**
 * Draws the 1080×1350 card. `snapshot` = optional Blob from the viewer. Returns a PNG Blob.
 * now/prev = summarize() results; exercises = [{ name }].
 */
export async function makeShareCard({ now, prev, snapshot, exercises = [], demo = false }) {
  if (prev?.coverage?.limited || now.coverage?.limited) prev = null;
  const W = 1080, H = 1350;
  const c = Object.assign(document.createElement("canvas"), { width: W, height: H });
  const ctx = c.getContext("2d");
  const font = (w, s) => `${w} ${s}px Inter, "Segoe UI", system-ui, sans-serif`;
  ctx.fillStyle = "#0b1220"; ctx.fillRect(0, 0, W, H);
  const g = ctx.createRadialGradient(300, 520, 40, 300, 520, 620);
  g.addColorStop(0, "#1a2a44"); g.addColorStop(1, "#0b1220");
  ctx.fillStyle = g; ctx.fillRect(0, 120, 600, 1000);

  // Header
  ctx.fillStyle = "#60dfc2"; roundRect(ctx, 60, 56, 16, 40, 8); ctx.fill();
  ctx.fillStyle = "#eef3fa"; ctx.font = font(800, 40); ctx.fillText("CueLab", 92, 90);
  ctx.fillStyle = "#9caec4"; ctx.font = font(500, 30);
  const date = new Date(now.date).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  ctx.fillText(`${MODES[now.mode]?.label ?? now.mode} · ${date}${demo ? " · demo" : ""}`, 250, 90);

  // Skeleton snapshot
  if (snapshot) {
    try {
      const bmp = await createImageBitmap(snapshot);
      const s = Math.min(520 / bmp.width, 1000 / bmp.height);
      ctx.drawImage(bmp, 40 + (520 - bmp.width * s) / 2, 150 + (1000 - bmp.height * s) / 2, bmp.width * s, bmp.height * s);
      bmp.close?.();
    } catch { /* card works without the picture */ }
  }

  // Right column
  const X = 600, MW = 430;
  let y = 190;
  const rows = compare(prev, now);
  ctx.fillStyle = "#eef3fa"; ctx.font = font(800, 38);
  ctx.fillText(prev ? "Then → now" : "Today", X, y); y += 26;
  ctx.font = font(500, 24); ctx.fillStyle = "#9caec4";
  if (prev) {
    const pd = new Date(prev.date).toLocaleDateString(undefined, { day: "numeric", month: "short" });
    y = wrap(ctx, `Compared with ${pd}`, X, y + 22, MW, 30);
  } else {
    y = wrap(ctx, (now.coverage?.limited ? "Limited assessment: more clear repetitions needed." : "Your baseline. Re-test in 6 weeks to see the change."), X, y + 22, MW, 30, 2);
  }
  if (now.coverage) y = wrap(ctx, `${now.coverage.usable_reps} clear repetitions of ${now.coverage.detected_reps} seen (target ${now.coverage.target_reps}).`, X, y + 22, MW, 30, 2);
  y += 18;
  const list = prev ? rows.slice(0, 4) : now.flags.slice(0, 4).map((f) => ({ title: f.title, after: f, before: null }));
  if (!list.length) {
    ctx.fillStyle = "#60dfc2"; ctx.font = font(700, 32);
    y = wrap(ctx, (now.coverage?.limited ? "Not enough clear movement to judge; no findings here does not mean good form." : "No findings. Nice work!"), X, y + 20, MW, 40);
  }
  for (const r of list) {
    const lvl = r.after?.level ?? "info";
    ctx.fillStyle = LEVELS[lvl] ?? LEVELS.info;
    roundRect(ctx, X, y, 12, 84, 6); ctx.fill();
    ctx.fillStyle = "#eef3fa"; ctx.font = font(700, 28);
    const ny = wrap(ctx, r.title, X + 28, y + 30, MW - 28, 34, 2);
    ctx.font = font(500, 24);
    if (r.before && r.after) {
      ctx.fillStyle = r.better ? "#60dfc2" : "#ff9b84";
      ctx.fillText(`${fmt(r.before)} → ${fmt(r.after)}`, X + 28, ny + 4);
    } else if (r.before && !r.after) {
      ctx.fillStyle = "#60dfc2"; ctx.fillText(`Gone (was ${fmt(r.before)})`, X + 28, ny + 4);
    } else {
      ctx.fillStyle = "#9caec4"; ctx.fillText(fmt(r.after), X + 28, ny + 4);
    }
    y = ny + 46;
  }

  if (exercises.length) {
    y += 10;
    ctx.fillStyle = "#eef3fa"; ctx.font = font(800, 30); ctx.fillText("Working on", X, y); y += 42;
    ctx.font = font(500, 26); ctx.fillStyle = "#cfe9e1";
    for (const e of exercises.slice(0, 3)) { y = wrap(ctx, `• ${e.name}`, X, y, MW, 34, 1) + 4; }
  }

  // Footer
  ctx.fillStyle = "#26364e"; ctx.fillRect(60, H - 150, W - 120, 2);
  ctx.fillStyle = "#9caec4"; ctx.font = font(500, 24);
  ctx.fillText("Webcam wellness check, not a diagnosis. Video never left the device.", 60, H - 100);
  ctx.fillText("Group-level outlooks, not a prediction for one person.", 60, H - 66);
  return new Promise((res) => c.toBlob(res, "image/png"));
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
