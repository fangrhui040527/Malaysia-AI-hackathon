// Plain-language copy for the summary's named conditions. Pure: unit-tested with
// `node --test tests/js/conditions.test.mjs`. Levels and titles come from the shared wording; the card colours
// reuse the region card tones.
import { CONDITION_TITLES, DISCLAIMER, levelLabel } from "../app/wording.js";

const TONES = { low: "normal", possible: "watch", likely: "check", unknown: "unknown" };
const PATTERNS = { straight: "no clear curve", c_curve: "C-shaped curve", s_curve: "S-shaped curve" };

const LINES = {
  scoliosis: {
    low: "No clear sideways curve in this scan.",
    possible: "A sideways curve may be present. A check with a doctor or physiotherapist is worthwhile.",
    likely: "A clear sideways curve shows in this scan. Please see a doctor; an X-ray can measure it properly.",
  },
  uneven_side_bend: {
    low: "Bends about as far to each side.",
    possible: "Bends a little further to one side. Worth monitoring.",
    likely: "Bends clearly further to one side. A check with a physiotherapist is recommended; this can come with "
      + "a sideways curve or with tight muscles.",
  },
  default: {
    low: "Within the typical range in this scan.",
    possible: "A little more than typical. Worth monitoring.",
    likely: "Clearly more than typical. A check with a physiotherapist or doctor is recommended.",
  },
};
const NOT_MEASURED = "Not measured: that step was skipped or unclear.";

export function conditionView(c) {
  const lines = LINES[c.id] ?? LINES.default;
  let angle = "";
  if (c.angle_deg != null) {
    angle = `About ${Math.round(c.angle_deg)}°`;
    if (c.id === "scoliosis" && c.pattern) angle += ` (${PATTERNS[c.pattern] ?? c.pattern})`;
    if (c.id === "uneven_side_bend") angle += " difference";
  }
  return {
    title: CONDITION_TITLES[c.id] ?? c.id,
    chip: levelLabel(c.level),
    tone: TONES[c.level] ?? "unknown",
    angle,
    line: c.level === "unknown" ? NOT_MEASURED : lines[c.level],
    evidence: c.evidence ?? [],
    footer: c.id === "scoliosis" ? "A camera estimate. Only an X-ray can confirm a curve and its exact angle."
      : DISCLAIMER,
  };
}
