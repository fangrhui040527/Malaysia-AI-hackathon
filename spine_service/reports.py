"""Plain-text reports for stored sessions: what search, history and coach memory read.
Built only from stored numbers and wording, so the same result always gives the same report.
Words come from spine_service/wording.py, the same plain wording the pages show."""
import re

from spine_service.coach import tables
from spine_service.contract import SpinalStatus
from spine_service.wording import CONDITION_TITLES, MEASUREMENT_NAMES, REGION_NAMES, level_label, side_word


def _day(created_at: str) -> str:
    return created_at[:10]


def _place(region_id: str) -> str:
    """"knee_L" -> "left knee", "upper_back" -> "upper back"."""
    m = re.fullmatch(r"(.+)_(L|R)", region_id)
    if m:
        return f"{'left' if m.group(2) == 'L' else 'right'} {m.group(1).replace('_', ' ')}"
    return region_id.replace("_", " ")


def _exercise_name(exercise_id: str) -> str:
    names = {e["id"]: e["name"] for e in tables()["exercises"]["exercises"]}
    return names.get(exercise_id, exercise_id.replace("_", " "))


def spine_report(summary: SpinalStatus, created_at: str) -> str:
    lines = [f"Spine scan on {_day(created_at)}."]
    for c in summary.conditions:
        line = f"{CONDITION_TITLES.get(c.id, c.id)}: {level_label(c.level).lower()}"
        if c.angle_deg is not None and c.level != "unknown":
            line += f", about {c.angle_deg:.0f}°"
        lines.append(line + "." + "".join(f" {e}" for e in c.evidence))
    for r in summary.regions:
        if r.angles:
            values = ", ".join(f"{MEASUREMENT_NAMES.get(m, m.replace('_deg', '').replace('_', ' '))} {v:.1f}°"
                               for m, v in r.angles.items())
            lines.append(f"{REGION_NAMES.get(r.id, r.id)}: {level_label(r.status).lower()} ({values}).")
    if summary.quality.issues:
        lines.append("Some steps were skipped or unclear.")
    return "\n".join(lines)


def body_report(body: dict, created_at: str) -> str:
    lines = [f"Body check ({body['mode']}) on {_day(created_at)}."]
    stats = body.get("stats") or {}
    limited = bool(stats.get("upload") and stats.get("limited"))
    if stats.get("upload"):
        label = "Limited assessment" if limited else "Recorded-video assessment"
        lines.append(f"{label}: {stats.get('usable_reps', 0):g} clear lunges out of "
                     f"{stats.get('detected_reps', 0):g} seen (target {stats.get('target_reps', 10):g}).")
        if limited:
            lines.append("More clear repetitions are needed for a full set. No findings in an area does not mean "
                         "good form there.")
    flags = body.get("flags") or []
    if flags:
        lines.append("Findings:")
        for f in flags:
            side = side_word(f.get("side"))
            lines.append(f"{f.get('title', f.get('rule'))} ({side + ', ' if side else ''}"
                         f"{level_label(f.get('level')).lower()}, in {f.get('count')} of {f.get('outOf')} repetitions).")
    elif limited:
        lines.append("Not enough clear movement for a full assessment; no findings in the clear repetitions.")
    else:
        lines.append("No findings.")
    pain = (body.get("answers") or {}).get("pain") or []
    if pain:
        lines.append("Pain marked: " + ", ".join(_place(p) for p in pain) + ".")
    coach = body.get("coach") or {}
    if coach.get("headline"):
        lines.append(f"Coach: {coach['headline']}")
    picks = [e.get("id") for e in coach.get("exercises") or [] if e.get("id")]
    if picks:
        lines.append("Exercises suggested: " + ", ".join(_exercise_name(p) for p in picks) + ".")
    return "\n".join(lines)


def coach_answer_report(question: str, answer: str) -> str:
    return f"Question to the coach: {question}\nAnswer: {answer}"
