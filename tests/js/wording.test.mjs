// Run: node --test tests/js/wording.test.mjs
// Shared plain wording, and a scan of every user-facing page, script and data file for jargon.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  CONDITION_TITLES, LEVEL_LABELS, findingCount, levelLabel, sideWord, similarityWords, vertebraName,
} from "../../spine_service/static/app/wording.js";

test("every internal level name maps to one of four plain labels", () => {
  for (const l of ["ok", "normal", "low", "info"]) assert.equal(levelLabel(l), "Within typical range");
  for (const l of ["watch", "possible"]) assert.equal(levelLabel(l), "Worth monitoring");
  for (const l of ["check", "likely"]) assert.equal(levelLabel(l), "Check-up recommended");
  for (const l of ["unknown", undefined, "nonsense"]) assert.equal(levelLabel(l), "Not measured");
  assert.deepEqual(Object.values(LEVEL_LABELS).length, 4);
});

test("condition titles put the everyday words first and any medical term in brackets", () => {
  for (const title of Object.values(CONDITION_TITLES)) assert.match(title, /^[A-Z][a-z][^(]*( \([a-z]+\))?$/);
  assert.equal(CONDITION_TITLES.scoliosis, "Sideways curve of the spine (scoliosis)");
});

test("small helpers", () => {
  assert.equal(sideWord("L"), "left side");
  assert.equal(sideWord("right"), "right side");
  assert.equal(sideWord(null), "");
  assert.equal(findingCount(0), "no findings");
  assert.equal(findingCount(1), "1 finding");
  assert.equal(findingCount(3), "3 findings");
  assert.equal(vertebraName("T6"), "Upper-back bone 6 (T6)");
  assert.equal(vertebraName("C1"), "Neck bone 1 (C1)");
  assert.equal(vertebraName("L5"), "Lower-back bone 5 (L5)");
  assert.equal(vertebraName("pelvis"), "pelvis");
  assert.equal(similarityWords(0.05), "very similar");
  assert.equal(similarityWords(7.2), "somewhat similar");
});

// ---------- jargon scan ----------
const ROOT = new URL("../../spine_service/static/", import.meta.url);
const USER_FACING = [
  "app/index.html", "app/reports.html", "app/doctor.html", "app/care.html",
  "app/shell.js", "app/body-shell.js", "app/store.js", "app/report-view.js",
  "app/report-data.js", "app/report-print.html", "app/save-button.js",
  "scan/index.html", "scan/spine.html", "scan/app.js", "scan/conditions.js", "scan/protocol.js",
  "scan/explanation.js", "scan/spine3d.js",
  "body/index.html", "body/app.js", "body/share.js", "body/rules.js", "body/contract.js",
  "body/movement.js", "body/motion-anatomy.js", "body/motion-badminton.js", "body/motion-clip.js", "body/motion-gif.js",
  "body/data/rules.json", "body/data/outlook.json", "body/data/exercises.json",
  "history/profiles.js",
];
/** String literals in JS source; template literals give their text parts only (the ${...} code is lexed as code). */
function jsStrings(src) {
  const out = [];
  let i = 0, prev = "";
  const code = (stopAtBrace) => {
    let depth = 0;
    while (i < src.length) {
      const c = src[i], n = src[i + 1];
      if (c === "/" && n === "/") { while (i < src.length && src[i] !== "\n") i++; continue; }
      if (c === "/" && n === "*") { i = src.indexOf("*/", i + 2) + 2; continue; }
      if (c === '"' || c === "'") { quoted(c); prev = "x"; continue; }
      if (c === "`") { template(); prev = "x"; continue; }
      if (c === "/" && /^$|[(,=:[!&|?{};]/.test(prev)) { regex(); prev = "x"; continue; }
      if (c === "{") depth++;
      if (c === "}") { if (stopAtBrace && depth === 0) { i++; return; } depth--; }
      if (!/\s/.test(c)) prev = c;
      i++;
    }
  };
  const quoted = (q) => {
    let s = "";
    for (i++; i < src.length && src[i] !== q; i++) s += src[i] === "\\" ? src[++i] : src[i];
    i++;
    out.push(s);
  };
  const template = () => {
    let s = "";
    for (i++; i < src.length && src[i] !== "`"; i++) {
      if (src[i] === "\\") { s += src[++i]; continue; }
      if (src[i] === "$" && src[i + 1] === "{") { i += 2; s += " "; code(true); i--; continue; }
      s += src[i];
    }
    i++;
    out.push(s);
  };
  const regex = () => {
    let cls = false;
    for (i++; i < src.length; i++) {
      if (src[i] === "\\") { i++; continue; }
      if (src[i] === "[") cls = true;
      else if (src[i] === "]") cls = false;
      else if (src[i] === "/" && !cls) break;
    }
    i++;
  };
  code(false);
  return out;
}

/** Text a person can read: string literals (JS), text and labels (HTML), string values (JSON, not "_" notes). */
function readableText(path) {
  const src = readFileSync(new URL(path, ROOT), "utf-8");
  if (path.endsWith(".json")) {
    const out = [];
    const walk = (v) => {
      if (typeof v === "string") out.push(v);
      else if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) if (!k.startsWith("_")) walk(x);
    };
    walk(JSON.parse(src));
    return out;
  }
  if (path.endsWith(".html")) {
    const html = src.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<style[\s\S]*?<\/style>/g, "");
    const attrs = [...html.matchAll(/(?:title|aria-label|placeholder|alt)="([^"]*)"/g)].map((m) => m[1]);
    return [...attrs, ...html.replace(/<[^>]*>/g, "\n").split("\n")];
  }
  return jsStrings(src);
}

const visible = (s) => s.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
const OLD_LABELS = new Set(["Watch", "Check", "Looks good", "Typical", "Low", "Possible", "Likely", "Keep an eye on it", "Worth a check-up"]);
const MEDICAL = /\b(scoliosis|kyphosis|lordosis|valgus|obliquity|osteoporosis|ACL|rotator cuff|Cobb|lumbar|thoracic|cervical|sagittal|vertebra)\b/i;
// Sport and gym shorthand, units and symbols that read as jargon.
const SHORTHAND = /\breps?\b|trophy pose|contact angle|step rate|% drift|L\/R|±|\bsymmetry\b/i;

test("no jargon in anything a person reads", () => {
  const problems = [];
  for (const path of USER_FACING) {
    for (const raw of readableText(path)) {
      const text = visible(raw);
      if (!text) continue;
      if (OLD_LABELS.has(text)) problems.push(`${path}: old level label "${text}"`);
      if (!/\s/.test(text)) continue; // single tokens are ids, classes and selectors
      if (/\b(un)?flag(s|ged|ging)?\b/i.test(text)) problems.push(`${path}: "flag" in "${text.slice(0, 90)}"`);
      if (/Keep an eye on it|Worth a check-up/.test(text)) problems.push(`${path}: old level wording in "${text.slice(0, 90)}"`);
      const outsideBrackets = text.replace(/\([^)]*\)/g, "");
      const term = MEDICAL.exec(outsideBrackets);
      if (term) problems.push(`${path}: "${term[0]}" outside brackets in "${text.slice(0, 90)}"`);
      const short = SHORTHAND.exec(text);
      if (short) problems.push(`${path}: shorthand "${short[0]}" in "${text.slice(0, 90)}"`);
    }
  }
  assert.equal(problems.length, 0, `Jargon found:\n${problems.join("\n")}`);
});
