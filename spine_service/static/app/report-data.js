// What a saved report keeps, and how it leaves the app. Pure (no DOM): unit-tested with
// `node --test tests/js/report-data.test.mjs`.
//   spinePayload / bodyPayload: everything important from a results screen (never video, images or raw frames)
//   bonesTable: each spine bone's tilt in plain words
//   dataFile / fileName: the "Download data" file and the name for both downloads
import { findings } from "./store.js";
import {
  ANGLE_NOTE, CONDITION_TITLES, DISCLAIMER, MEASUREMENT_NAMES, REGION_NAMES, levelLabel, sideWord, vertebraName,
} from "./wording.js";

export const DATA_FILE_VERSION = 1;

/** A finished spine scan: the full summary plus what the person read on the results screen. */
export function spinePayload(summary, { explanations = {}, skippedSteps = [], scanId = null } = {}) {
  return { summary, explanations, skipped_steps: skippedSteps, scan_id: scanId };
}

/** A finished body check: findings, stats, coach advice and the start-screen answers. The general check keeps
 *  its movement ranges and summary sentences (`ranges`, `notes`) instead of findings. */
export function bodyPayload({ mode, flags = [], stats = [], coach = null, exercises = [], answers = {}, coverage = null,
  demo = false, notes = [], ranges = null } = {}) {
  return {
    mode, flags, stats, answers, coverage, demo, notes, ranges,
    coach: coach && { headline: coach.headline, outlook: coach.outlook, refer_text: coach.refer_text,
      bones: coach.bones ?? [], source: coach.source },
    exercises, // [{ name, why }]: names, so the report reads without the exercise tables
  };
}

const ORDER = ["skull", ..."C1 C2 C3 C4 C5 C6 C7".split(" "), ...Array.from({ length: 12 }, (_, i) => `T${i + 1}`),
  ..."L1 L2 L3 L4 L5".split(" "), "pelvis", "shoulder_girdle"];
const OTHER_BONES = { skull: "Head", pelvis: "Pelvis", shoulder_girdle: "Shoulders" };

// Bone angles in degrees [x, y, z]: x + = forward; z + = top leans to the viewer's right facing the person,
// which is the person's own left (same convention as scan/spinemap.js describeAngle).
function tiltWords(x, z) {
  const parts = [];
  if (Math.abs(x) >= 0.5) parts.push(`${Math.abs(x).toFixed(1)}° ${x > 0 ? "forward" : "back"}`);
  if (Math.abs(z) >= 0.5) parts.push(`${Math.abs(z).toFixed(1)}° to the ${z > 0 ? "left" : "right"}`);
  return parts.join(" · ") || "level";
}

/** Rows for the "Spine bones" table, head to pelvis: { id, name, forward_deg, sideways_deg, text }. */
export function bonesTable(bones = {}) {
  return Object.keys(bones)
    .sort((a, b) => (ORDER.indexOf(a) + 1 || 99) - (ORDER.indexOf(b) + 1 || 99))
    .map((id) => {
      const [x = 0, , z = 0] = bones[id] ?? [];
      return { id, name: OTHER_BONES[id] ?? vertebraName(id), forward_deg: x, sideways_deg: z, text: tiltWords(x, z) };
    });
}

/** "CueLab Spine posture scan 2026-12-06": the name for the PDF and the data file. */
export function fileName(r) {
  return `CueLab ${r.title} ${String(r.date).slice(0, 10)}`.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim();
}

/** The "Download data" file: readable sections first, then the full saved record. */
export function dataFile(r, personName, now = new Date()) {
  const p = r.payload || {};
  const out = {
    format: "CueLab report", version: DATA_FILE_VERSION, exported_at: now.toISOString(),
    note: `${DISCLAIMER} ${ANGLE_NOTE} No video or images.`,
    person: personName ?? null,
    report: { title: r.title, kind: r.kind, date: r.date, overall: levelLabel(r.level) },
    findings: findings(r).map((f) => ({ finding: f.text, level: levelLabel(f.level) })),
  };
  if (r.kind === "spine") {
    const s = p.summary || {};
    out.spine = {
      conditions: (s.conditions || []).map((c) => ({
        name: CONDITION_TITLES[c.id] ?? c.id, level: levelLabel(c.level), angle_deg: c.angle_deg ?? null,
        details: c.evidence ?? [],
      })),
      measurements: (s.regions || []).filter((g) => Object.keys(g.angles || {}).length).map((g) => ({
        area: REGION_NAMES[g.id] ?? g.id, level: levelLabel(g.status),
        values: Object.fromEntries(Object.entries(g.angles).map(([m, v]) => [MEASUREMENT_NAMES[m] ?? m, v])),
      })),
      spine_bones: bonesTable(s.bones).map(({ name, forward_deg, sideways_deg }) => ({ bone: name, forward_deg, sideways_deg })),
      spine_line_from_behind: s.back_profile ?? null,
      side_bending: s.side_bend ?? null,
      skipped_steps: p.skipped_steps ?? [],
      explanations: p.explanations ?? {},
    };
  } else {
    out.body = {
      check: p.mode ?? null,
      statistics: p.stats ?? [],
      findings: (p.flags || []).map((f) => ({
        finding: f.title, level: levelLabel(f.level), side: sideWord(f.side) || null,
        measured: f.value ?? null, typical_limit: f.threshold ?? null, unit: f.unit ?? "",
        repetitions: f.outOf ? `${f.count} of ${f.outOf}` : null,
      })),
      coach: p.coach ?? null,
      exercises: p.exercises ?? [],
      summary_notes: p.notes ?? [],
      movement_ranges: p.ranges ?? null,
      answers: p.answers ?? {},
    };
  }
  out.saved_record = p;
  return out;
}
