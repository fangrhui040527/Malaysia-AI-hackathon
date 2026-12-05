"""Plain-text reports for stored sessions: what search, history and coach memory read.
Built only from stored numbers and wording, so the same result always gives the same report."""
from spine_service.contract import SpinalStatus

CONDITION_TITLES = {
    "scoliosis": "Scoliosis (sideways curve)", "uneven_side_bend": "Uneven side bending",
    "kyphosis": "Rounded upper back (kyphosis)",
    "hyperlordosis": "Deep lower-back curve (lordosis)", "flat_back": "Flat lower back",
    "forward_head": "Forward head posture", "pelvic_tilt": "Pelvic tilt",
}
REGION_NAMES = {"neck": "Neck", "upper_back": "Upper back", "lower_back": "Lower back", "pelvis": "Pelvis",
                "shoulders": "Shoulders"}
LEVEL_WORDS = {"low": "low", "possible": "possible", "likely": "likely", "unknown": "not measured"}


def _day(created_at: str) -> str:
    return created_at[:10]


def spine_report(summary: SpinalStatus, created_at: str) -> str:
    lines = [f"Spine scan on {_day(created_at)}."]
    for c in summary.conditions:
        line = f"{CONDITION_TITLES.get(c.id, c.id)}: {LEVEL_WORDS[c.level]}"
        if c.angle_deg is not None and c.level != "unknown":
            line += f", about {c.angle_deg:.0f}°"
        lines.append(line + "." + "".join(f" {e}" for e in c.evidence))
    for r in summary.regions:
        if r.angles:
            values = ", ".join(f"{m.replace('_deg', '').replace('_', ' ')} {v:.1f}°" for m, v in r.angles.items())
            lines.append(f"{REGION_NAMES.get(r.id, r.id)}: {r.status} ({values}).")
    if summary.quality.issues:
        lines.append("Some steps were skipped or unclear.")
    return "\n".join(lines)


def body_report(body: dict, created_at: str) -> str:
    lines = [f"Body check ({body['mode']}) on {_day(created_at)}."]
    stats = body.get("stats") or {}
    limited = bool(stats.get("upload") and stats.get("limited"))
    if stats.get("upload"):
        label = "Limited assessment" if limited else "Recorded-video assessment"
        lines.append(f"{label}: {stats.get('usable_reps', 0):g} usable lunges out of "
                     f"{stats.get('detected_reps', 0):g} detected (target {stats.get('target_reps', 10):g}).")
        if limited:
            lines.append("More clear repetitions are needed for a full set. Unflagged areas are not proof of good form.")
    flags = body.get("flags") or []
    if flags:
        for f in flags:
            side = {"L": "left side, ", "R": "right side, "}.get(f.get("side") or "", "")
            lines.append(f"{f.get('title', f.get('rule'))} ({side}{f.get('level')}, {f.get('count')} of "
                         f"{f.get('outOf')} reps).")
    elif limited:
        lines.append("Insufficient evidence for a full assessment; no repeated flags in the usable sample.")
    else:
        lines.append("No repeated risk patterns.")
    pain = (body.get("answers") or {}).get("pain") or []
    if pain:
        lines.append("Pain marked: " + ", ".join(p.replace("_L", " L").replace("_R", " R").replace("_", " ") for p in pain) + ".")
    coach = body.get("coach") or {}
    if coach.get("headline"):
        lines.append(f"Coach: {coach['headline']}")
    picks = [e.get("id") for e in coach.get("exercises") or [] if e.get("id")]
    if picks:
        lines.append("Exercises suggested: " + ", ".join(p.replace("_", " ") for p in picks) + ".")
    return "\n".join(lines)


def coach_answer_report(question: str, answer: str) -> str:
    return f"Question to the coach: {question}\nAnswer: {answer}"
