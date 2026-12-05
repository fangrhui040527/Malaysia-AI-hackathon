// Plain-language copy for the summary's named conditions. Pure: unit-tested with
// `node --test tests/js/conditions.test.mjs`. Levels reuse the region card colours.

const TITLES = {
  scoliosis: "Scoliosis (sideways curve)",
  uneven_side_bend: "Uneven side bending",
  kyphosis: "Rounded upper back (kyphosis)",
  hyperlordosis: "Deep lower-back curve (lordosis)",
  flat_back: "Flat lower back",
  forward_head: "Forward head posture",
  pelvic_tilt: "Pelvic tilt",
};
const CHIPS = { low: "Low", possible: "Possible", likely: "Likely", unknown: "Not measured" };
const TONES = { low: "normal", possible: "watch", likely: "check", unknown: "unknown" };
const PATTERNS = { straight: "no clear curve", c_curve: "C-curve", s_curve: "S-curve" };

const LINES = {
  scoliosis: {
    low: "No clear sideways curve in this scan.",
    possible: "A sideways curve may be present. Worth a check with a doctor or physiotherapist.",
    likely: "A clear sideways curve shows in this scan. Please see a doctor; an X-ray can measure it properly.",
  },
  uneven_side_bend: {
    low: "Bends about as far to each side.",
    possible: "Bends a little further to one side. Keep an eye on it.",
    likely: "Bends clearly further to one side. Worth a check with a physiotherapist; it can go with a sideways "
      + "curve or with tight muscles.",
  },
  default: {
    low: "Within the typical range in this scan.",
    possible: "A bit more than typical. Keep an eye on it.",
    likely: "Clearly more than typical. Consider a check with a physiotherapist or doctor.",
  },
};
const NOT_MEASURED = "Not measured: that step was skipped or unclear.";

export function conditionView(c) {
  const lines = LINES[c.id] ?? LINES.default;
  let angle = "";
  if (c.angle_deg != null) {
    angle = `≈ ${Math.round(c.angle_deg)}°`;
    if (c.id === "scoliosis" && c.pattern) angle += ` (${PATTERNS[c.pattern] ?? c.pattern})`;
    if (c.id === "uneven_side_bend") angle += " difference";
  }
  return {
    title: TITLES[c.id] ?? c.id,
    chip: CHIPS[c.level] ?? c.level,
    tone: TONES[c.level] ?? "unknown",
    angle,
    line: c.level === "unknown" ? NOT_MEASURED : lines[c.level],
    evidence: c.evidence ?? [],
    footer: c.id === "scoliosis" ? "Camera estimate. Only an X-ray can confirm a curve and its exact angle."
      : "Camera estimate, not a diagnosis.",
  };
}
