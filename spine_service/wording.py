"""Plain, professional wording for text the service writes for people (saved reports, coach fallbacks, finding
explanations). Mirrors static/app/wording.js; tests/test_wording.py keeps the two the same."""

LEVEL_LABELS = {
    "ok": "Within typical range",
    "watch": "Worth monitoring",
    "check": "Check-up recommended",
    "unknown": "Not measured",
}

# Each part of the app names the same steps differently inside (region status, condition level, body check).
_LEVEL_KEY = {
    "ok": "ok", "normal": "ok", "low": "ok", "info": "ok",
    "watch": "watch", "possible": "watch",
    "check": "check", "likely": "check",
    "unknown": "unknown",
}

CONDITION_TITLES = {
    "scoliosis": "Sideways curve of the spine (scoliosis)",
    "uneven_side_bend": "Uneven side bending",
    "kyphosis": "Rounded upper back (kyphosis)",
    "hyperlordosis": "Deep curve in the lower back (lordosis)",
    "flat_back": "Flat lower back",
    "forward_head": "Head held forward",
    "pelvic_tilt": "Tilted pelvis",
}

REGION_NAMES = {"neck": "Neck", "upper_back": "Upper back", "lower_back": "Lower back", "pelvis": "Pelvis",
                "shoulders": "Shoulders"}

# Words people read instead of each region measurement's internal name.
MEASUREMENT_NAMES = {
    "forward_deg": "forward lean", "kyphosis_deg": "upper-back curve", "lordosis_deg": "lower-back curve",
    "lateral_deg": "sideways bend", "tilt_deg": "forward or backward tilt", "obliquity_deg": "side-to-side tilt",
    "height_diff_deg": "height difference",
}

DISCLAIMER = "A camera estimate for screening, not a diagnosis."

# For any text the AI writes for people; added to the AI's instructions.
PLAIN_LANGUAGE_RULES = (
    "Write like a careful clinician talking to a patient: professional, calm and in everyday words. "
    "The input calls the results 'flags'; never use the word 'flag' with the person: call them 'findings'. "
    "Describe levels in these words only: 'check' = 'check-up recommended', 'watch' = 'worth monitoring', "
    "'ok' = 'within typical range'. "
    "Avoid medical, anatomy and sports-science terms (for example kyphosis, lordosis, scoliosis, valgus, thoracic, "
    "lumbar, cervical, lateral, sagittal, Cobb angle, threshold, metric, asymmetry, cadence, trophy pose, reps). "
    "If a medical term genuinely helps, give the everyday words first and the term once in brackets, for example "
    "'sideways curve of the spine (scoliosis)'. Write 'repetitions', not 'reps'.")


def level_label(level: str | None) -> str:
    return LEVEL_LABELS[_LEVEL_KEY.get(level or "", "unknown")]


def side_word(side: str | None) -> str:
    return {"L": "left side", "R": "right side", "left": "left side", "right": "right side"}.get(side or "", "")
