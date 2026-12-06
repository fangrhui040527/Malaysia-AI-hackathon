// Plain, professional wording shared by every page a person reads: reports, result cards, the body check and
// history. No jargon: findings, not "flags"; a medical term only in brackets after the everyday words.
// Pure (no DOM): unit-tested with `node --test tests/js/wording.test.mjs`. spine_service/wording.py mirrors the
// labels and titles for server-written reports; a test keeps the two the same.
// Import with a relative path ("../app/wording.js") so pages and node tests both resolve it.

export const LEVEL_LABELS = {
  ok: "Within typical range",
  watch: "Worth monitoring",
  check: "Check-up recommended",
  unknown: "Not measured",
};

// Each part of the app names the same steps differently inside (region status, condition level, body check).
const LEVEL_KEY = {
  ok: "ok", normal: "ok", low: "ok", info: "ok",
  watch: "watch", possible: "watch",
  check: "check", likely: "check",
  unknown: "unknown",
};
export const levelKey = (level) => LEVEL_KEY[level] ?? "unknown";
export const levelLabel = (level) => LEVEL_LABELS[levelKey(level)];

export const CONDITION_TITLES = {
  scoliosis: "Sideways curve of the spine (scoliosis)",
  uneven_side_bend: "Uneven side bending",
  kyphosis: "Rounded upper back (kyphosis)",
  hyperlordosis: "Deep curve in the lower back (lordosis)",
  flat_back: "Flat lower back",
  forward_head: "Head held forward",
  pelvic_tilt: "Tilted pelvis",
};

export const REGION_NAMES = {
  neck: "Neck", upper_back: "Upper back", lower_back: "Lower back", pelvis: "Pelvis", shoulders: "Shoulders",
};

// Words people read instead of each region measurement's internal name.
export const MEASUREMENT_NAMES = {
  forward_deg: "forward lean", kyphosis_deg: "upper-back curve", lordosis_deg: "lower-back curve",
  lateral_deg: "sideways bend", tilt_deg: "forward or backward tilt", obliquity_deg: "side-to-side tilt",
  height_diff_deg: "height difference",
};

export const FINDINGS_TITLE = "Findings from this scan";
export const NO_FINDINGS = "No findings. Posture and movement were within the typical range.";
export const DISCLAIMER = "A camera estimate for screening, not a diagnosis.";
export const ANGLE_NOTE = "Camera angles can be off by about 8°.";
export const PRIVACY_NOTE = "Only the measurements are saved; video never leaves your device.";

/** "left side" / "right side" for L, R, left or right; "" otherwise. */
export const sideWord = (side) => ({ L: "left side", R: "right side", left: "left side", right: "right side" }[side] ?? "");

/** "1 finding", "3 findings", "no findings". */
export const findingCount = (n) => (n ? `${n} finding${n === 1 ? "" : "s"}` : "no findings");

/** Spine bones by their place in the back, with the standard name in brackets: "Upper-back bone 6 (T6)". */
export function vertebraName(id) {
  const m = /^([CTL])(\d{1,2})$/.exec(id);
  if (!m) return id;
  const where = { C: "Neck", T: "Upper-back", L: "Lower-back" }[m[1]];
  return `${where} bone ${m[2]} (${id})`;
}

/** Distance between two spine shapes from the similar-scan search, in words. */
export const similarityWords = (distance) => (distance < 0.5 ? "very similar" : distance < 2 ? "similar" : "somewhat similar");
