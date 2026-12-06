"""Claude coach for the full-body MVP (/body/).

Input is the rule engine's flags plus the start-screen answers. Never images or landmarks: the request
models forbid extra fields. Claude explains the flagged bones, words the population-level one-year outlook
and picks exercises, but only from the ids the safety filter allows. Without an API key, or when the call
fails or is refused, a template built from the same tables answers instead, so the demo never breaks.
"""
from __future__ import annotations

import json
import logging
import os
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError

log = logging.getLogger(__name__)

MODEL = "claude-haiku-5-5"
EFFORT = "medium"  # coach advice and follow-up answers
DATA = Path(__file__).parent / "static/body/data"
MODES = ("badminton", "tennis", "basketball", "running", "swimming", "pickleball", "posture", "kids")
PAIN_REGIONS = (
    "head", "neck", "upper_back", "lower_back", "shoulder_L", "shoulder_R", "elbow_L", "elbow_R",
    "wrist_L", "wrist_R", "hip_L", "hip_R", "knee_L", "knee_R", "shin_L", "shin_R", "ankle_L", "ankle_R",
)
LANGS = {"en": "English", "ms": "Bahasa Melayu", "zh": "Simplified Chinese"}
REFER = ("You answered yes to a warning sign. Please see a doctor or physiotherapist before doing new "
         "exercises. CueLab is a wellness check, not a diagnosis.")
OUTLOOK_WORDS = {
    "knee_valgus": "knees caving in", "ankle_roll": "ankle control", "lumbar_extension": "lower-back arching",
    "serve_shoulder": "shoulder load on the serve", "stiff_landing": "stiff landings", "overstride": "overstriding",
    "swim_shoulder": "overhead shoulder reach", "fall_risk": "balance and falls", "forward_head": "forward head posture",
    "asymmetry": "left/right balance",
}
REFER_SIMPLE = "Please ask a grown-up to take you to a doctor or physio before trying new exercises."


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class FlagIn(Strict):
    rule: str = Field(max_length=80)
    level: Literal["watch", "check"]
    side: Literal["L", "R"] | None = None
    bones: list[str] = Field(max_length=16)
    metric: str = Field(max_length=60)
    value: float
    threshold: float
    count: int = Field(ge=0, le=1000)
    outOf: int = Field(ge=0, le=1000)
    unit: str = Field(default="", max_length=20)
    title: str = Field(max_length=120)
    cue: str = Field(default="", max_length=120)
    evidence: list[str] = Field(default_factory=list, max_length=10)
    outlook: str | None = Field(default=None, max_length=40)
    confidence: Literal["normal", "low"] = "normal"
    band: str | None = Field(default=None, max_length=20)
    extrapolated: bool | None = None
    fromRep: int | None = None


class Safety(Strict):
    red_flags: dict[str, bool] = Field(default_factory=dict, max_length=10)
    conditions: dict[str, bool] = Field(default_factory=dict, max_length=10)


class CoachRequest(Strict):
    mode: Literal[MODES]
    age: int | None = Field(default=None, ge=3, le=120)
    simple: bool = False
    lang: Literal["en", "ms", "zh"] = "en"
    flags: list[FlagIn] = Field(default_factory=list, max_length=30)
    pain: list[Literal[PAIN_REGIONS]] = Field(default_factory=list, max_length=len(PAIN_REGIONS))
    safety: Safety = Field(default_factory=Safety)
    training_hours: float | None = Field(default=None, ge=0, le=60)
    profile_id: int | None = Field(default=None, ge=1)  # coach memory: this person's saved reports


class AskRequest(Strict):
    question: str = Field(min_length=1, max_length=500)
    bone: str | None = Field(default=None, max_length=30)
    mode: Literal[MODES]
    age: int | None = Field(default=None, ge=3, le=120)
    simple: bool = False
    lang: Literal["en", "ms", "zh"] = "en"
    flags: list[FlagIn] = Field(default_factory=list, max_length=30)
    profile_id: int | None = Field(default=None, ge=1)
    session_id: int | None = Field(default=None, ge=1)  # saved session the answer is stored with


class BoneNote(BaseModel):
    bone: str
    why: str
    evidence_ids: list[str]


class Outlook(BaseModel):
    keep: list[str]
    fix: list[str]
    caveat: str


class ExercisePick(BaseModel):
    id: str
    why: str


class CoachAdvice(BaseModel):
    headline: str
    bones: list[BoneNote]
    outlook: Outlook
    exercises: list[ExercisePick]
    red_flag: bool
    refer_text: str


class CoachResponse(CoachAdvice):
    source: Literal["claude", "template"]
    model: str | None = None
    history_used: int = 0  # saved reports the coach was given


def _top_finding(history: list[str]) -> str:
    """'[date] Report title.\\nFirst finding.' -> 'date: First finding.' for the template fallbacks."""
    date, _, text = history[0].partition("] ")
    lines = text.splitlines()
    return f"{date.lstrip('[')}: {lines[1] if len(lines) > 1 else lines[0]}"


class AskResponse(BaseModel):
    answer: str
    source: Literal["claude", "template"]


def _schema() -> dict:
    """JSON schema for structured output: every object closed, every field required."""
    s = {"type": "string"}
    strs = {"type": "array", "items": s}
    def obj(props):
        return {"type": "object", "properties": props, "required": list(props), "additionalProperties": False}
    return obj({
        "headline": s,
        "bones": {"type": "array", "items": obj({"bone": s, "why": s, "evidence_ids": strs})},
        "outlook": obj({"keep": strs, "fix": strs, "caveat": s}),
        "exercises": {"type": "array", "items": obj({"id": s, "why": s})},
        "red_flag": {"type": "boolean"},
        "refer_text": s,
    })


@lru_cache(maxsize=1)
def tables() -> dict:
    return {n: json.loads((DATA / f"{n}.json").read_text(encoding="utf-8"))
            for n in ("rules", "norms", "evidence", "outlook", "exercises")}


def _kids(req) -> bool:
    return req.mode == "kids" or (req.age is not None and req.age < 18)


def has_red_flag(req: CoachRequest) -> bool:
    return any(req.safety.red_flags.values())


def allowed_exercises(req: CoachRequest) -> list[dict]:
    """Mirror of allowedExercises() in static/body/rules.js: targets, conditions, red flags, kids."""
    if has_red_flag(req):
        return []
    t = tables()
    conditions = {k for k, v in req.safety.conditions.items() if v}
    targets = {f.outlook for f in req.flags if f.outlook}
    if any(f.rule.startswith("symmetry.") for f in req.flags):
        targets.add("asymmetry")
    kids = _kids(req)
    return [e for e in t["exercises"]["exercises"]
            if set(e["targets"]) & targets and not set(e["avoid_if"]) & conditions
            and (e.get("kids_ok") if kids else not e.get("kids_only"))]


def _flag_bones(flags: list[FlagIn]) -> list[str]:
    seen: list[str] = []
    for f in sorted(flags, key=lambda f: f.level != "check"):
        for b in f.bones:
            if b not in seen:
                seen.append(b)
    return seen


def _pain_text(req) -> str:
    if not req.pain:
        return ""
    names = ", ".join(p.replace("_L", " (left)").replace("_R", " (right)").replace("_", " ") for p in req.pain)
    return f"You marked pain in: {names}. If it lasts more than a week, gets worse, or wakes you at night, see a physiotherapist."


def template_advice(req: CoachRequest, history: list[str] = ()) -> CoachResponse:
    """Deterministic answer from the tables: used offline and whenever the Claude call fails."""
    t = tables()
    simple = req.simple or _kids(req)
    caveat = t["outlook"]["caveat_simple" if simple else "caveat"]
    if history:
        caveat += f" Related saved session ({_top_finding(history)})"
    red = has_red_flag(req)
    flags = sorted(req.flags, key=lambda f: (f.level != "check", -f.count / max(f.outOf, 1)))
    if not flags:
        headline = "No findings in this session." if not simple else "Nice work! Nothing to fix today."
        keep = ["Keep moving the way you did today."]
        fix = ["Mix your training and increase it gradually to stay strong."]
    else:
        top = flags[0]
        headline = f"{top.title}: in {top.count} of {top.outOf} repetitions." if not simple else top.title
        keys = list(dict.fromkeys(f.outlook for f in flags if f.outlook and f.outlook in t["outlook"]["items"]))[:2]
        keep = [line for k in keys for line in t["outlook"]["items"][k]["keep"]][:4]
        fix = [line for k in keys for line in t["outlook"]["items"][k]["fix"]][:4]
    bone_notes = []
    for bone in _flag_bones(flags)[:6]:
        f = next(f for f in flags if bone in f.bones)
        limit_unit = f.unit[:1] if f.unit[:1] in ("°", "%") else f" {f.unit}".rstrip()
        why = (f"{f.title} ({f.value:g}{f.unit}, typical limit {f.threshold:g}{limit_unit}, "
               f"in {f.count} of {f.outOf} repetitions).")
        if f.confidence == "low":
            why += " The camera can only estimate this roughly."
        bone_notes.append(BoneNote(bone=bone, why=why, evidence_ids=[e for e in f.evidence if e in t["evidence"]]))
    picks: list[ExercisePick] = []
    flagged = {f.outlook for f in req.flags if f.outlook} | ({"asymmetry"} if any(f.rule.startswith("symmetry.") for f in req.flags) else set())
    for e in allowed_exercises(req):
        if len(picks) >= 4:
            break
        words = [OUTLOOK_WORDS.get(t, t.replace("_", " ")) for t in e["targets"] if t in flagged]
        picks.append(ExercisePick(id=e["id"], why=f"Helps with {' and '.join(words)}." if words else "General strength for your sport."))
    refer = (REFER_SIMPLE if simple else REFER) if red else _pain_text(req)
    return CoachResponse(headline=headline, bones=bone_notes, outlook=Outlook(keep=keep, fix=fix, caveat=caveat),
                         exercises=picks, red_flag=red, refer_text=refer, source="template",
                         history_used=len(history))


SYSTEM_RULES = """You are CueLab's movement coach. CueLab is a webcam wellness check for sport technique and posture. It is not a medical device and never diagnoses.

You receive JSON from CueLab's rule engine: flags that already passed a repetition test (for example "knee caved in on 7 of 10 lunges"), the bones each pattern loads, the user's mode (sport or posture), age, pain regions they tapped, safety answers, and the exercise ids the safety filter allows. You did not see any video. Do not add problems that are not in the flags, and do not change a flag's level.

Write for the person who did the session:
- headline: one sentence naming the most important pattern, or praising good form when there are no flags.
- bones: for each flagged bone that matters (at most 6, using the bone ids from the flags), say in 1-2 sentences what that bone does and why this movement pattern loads it. Cite evidence_ids only from the EVIDENCE table, and only ones that support the sentence.
- outlook: two short lists. keep = what studies of groups of people show for those who keep this pattern for a year; fix = what changes for those who fix it and build load gradually. Use the OUTLOOK table as your source. Never say "you will", never predict an individual injury, and never forecast a disease (no "you will get arthritis", "scoliosis" or "a stress fracture"). Put the measurement and population caveat in caveat.
- exercises: pick 2 to 4 ids from allowed_exercise_ids only, never anything else, and say in one sentence why each fits these flags. If allowed_exercise_ids is empty, return an empty list.
- red_flag: true if red_flag is true in the input. Then exercises must be empty and refer_text must ask them to see a doctor or physiotherapist first.
- refer_text: otherwise empty, unless they marked pain where a flag sits or a flag is at level check with pain; then gently suggest a physiotherapist check.

Reader: an ordinary person, not a doctor, physiotherapist, coach or sports scientist. Every sentence must make sense to them on the first read.
Style:
- Everyday words only. No medical, anatomy or sports-science terms (for example valgus, varus, kyphosis, lordosis, flexion, rotation, ACL, ligament, tendon, patella, tibia, femur, biomechanics, kinematics, threshold, asymmetry, bilateral). Name body parts the everyday way: "kneecap", "shin bone", "thigh bone", "lower back", "hip". If a medical term truly helps, give the everyday words first and the term once in brackets, for example "the main ligament inside the knee (ACL)".
- The input calls each result a "flag". Never write "flag" or "flagged" to the person: call them "findings", for example "this session's main finding". Describe a level only in these words: check = "check-up recommended", watch = "worth monitoring". Write "repetitions", never "reps".
- Professional and calm, like a careful clinician explaining results to a patient, while staying warm.
- Say what a number means instead of leaving it bare: "your knee moved inward a bit more than our limit on most lunges", not "15.7° vs 15° threshold". At most one number in a sentence.
- Never show ids, codes or field names in the sentences you write (headline, why, outlook, caveat, refer_text, answers): no evidence ids, rule ids or bone ids such as "ISB2005" or "patella_R". The fields bones[].bone, exercises[].id and evidence_ids are never shown to the reader and must still hold the exact ids from the input.
- When you mention research, say "studies of groups of players found ..." without study names, years or codes.
- Talk to the person as "you". Short sentences of about 20 words at most, active voice, warm and direct. No alarm words such as "damage", "danger" or "permanent". For low-confidence findings, say the camera can only estimate them roughly.
- Plain text only: no markdown, headings, bullet symbols or bold. When simple_words is true (kids or the simple-words toggle), use words a 10-year-old knows and at most 15 words per sentence. Write every text field in the language given in lang. Keep bone ids, exercise ids and evidence ids exactly as given.

history, when present, holds this person's earlier saved CueLab reports (newest or most relevant first, each dated). Use it only to note progress or a repeated pattern in one short clause, for example "your knee caved in less than on 2026-11-02". It never changes today's flags or levels, and it is not a diagnosis.

When asked a free-text follow-up question instead, answer in at most 120 words, in the same plain style and language, as one or two short paragraphs, using only the flags and tables. If the question is about pain, injury, playing through pain, medication or a diagnosis, say you can't assess that and suggest a physiotherapist or doctor."""


@lru_cache(maxsize=1)
def system_prompt() -> str:
    t = tables()
    exercises = [{k: e[k] for k in ("id", "name", "targets", "dose", "steps", "evidence", "avoid_if")}
                 for e in t["exercises"]["exercises"]]
    rules = [{k: r[k] for k in ("id", "title", "bones", "outlook", "evidence")} for r in t["rules"]["rules"]]
    return "\n\n".join([
        SYSTEM_RULES,
        "EVIDENCE (id -> paraphrased finding):\n" + json.dumps(
            {k: {"title": v["title"], "finding": v["finding"], "strength": v["strength"]}
             for k, v in t["evidence"].items() if not k.startswith("_")}, ensure_ascii=False),
        "OUTLOOK (population-level scenarios by pattern):\n" + json.dumps(t["outlook"], ensure_ascii=False),
        "RULES (what each flag means):\n" + json.dumps(rules, ensure_ascii=False),
        "EXERCISES:\n" + json.dumps(exercises, ensure_ascii=False),
    ])


def claude_ready() -> bool:
    return bool(os.environ.get("ANTHROPIC_API_KEY") or os.environ.get("ANTHROPIC_AUTH_TOKEN"))


class Coach:
    """Holds the Anthropic client. `client` can be injected for tests."""

    def __init__(self, client=None):
        self._client = client

    @property
    def enabled(self) -> bool:
        return self._client is not None or claude_ready()

    def client(self):
        if self._client is None:
            import anthropic
            self._client = anthropic.Anthropic(max_retries=1, timeout=90)
        return self._client

    def status(self) -> dict:
        return {"claude": self.enabled, "model": MODEL}

    def _call(self, payload: dict, *, schema: bool, max_tokens: int) -> str | None:
        # Haiku has no server-side refusal fallback: a refusal returns None and the template answers.
        output_config: dict = {"effort": EFFORT}
        if schema:
            output_config["format"] = {"type": "json_schema", "schema": _schema()}
        resp = self.client().messages.create(
            model=MODEL,
            max_tokens=max_tokens,
            output_config=output_config,
            system=[{"type": "text", "text": system_prompt(), "cache_control": {"type": "ephemeral"}}],
            messages=[{"role": "user", "content": json.dumps(payload, ensure_ascii=False)}],
        )
        if resp.stop_reason in ("refusal", "max_tokens"):
            log.warning("Claude coach stopped: %s", resp.stop_reason)
            return None
        return next((b.text for b in resp.content if b.type == "text"), None)

    def advise(self, req: CoachRequest, history: list[str] = ()) -> CoachResponse:
        fallback = template_advice(req, history)
        if not self.enabled:
            return fallback
        allowed = [e["id"] for e in allowed_exercises(req)]
        payload = {
            "task": "advise", "mode": req.mode, "age": req.age, "simple_words": req.simple or _kids(req),
            "lang": LANGS[req.lang], "flags": [f.model_dump(exclude_none=True) for f in req.flags],
            "pain_regions": req.pain, "red_flag": has_red_flag(req), "training_hours_per_week": req.training_hours,
            "allowed_exercise_ids": allowed,
        }
        if history:
            payload["history"] = list(history)
        try:
            text = self._call(payload, schema=True, max_tokens=8000)
            if not text:
                return fallback
            advice = CoachAdvice.model_validate_json(text)
        except (ValidationError, ValueError) as exc:
            log.warning("Claude coach returned unusable JSON: %s", exc)
            return fallback
        except Exception as exc:  # network, auth, rate limit: the template keeps the demo running
            log.warning("Claude coach unavailable (%s); using template", type(exc).__name__)
            return fallback
        out = self._sanitize(advice, req, allowed, fallback)
        out.history_used = len(history)
        return out

    def _sanitize(self, advice: CoachAdvice, req: CoachRequest, allowed: list[str], fallback: CoachResponse) -> CoachResponse:
        """Never trust ids from the model: keep only flagged bones, known evidence and allowed exercises."""
        known_evidence = set(tables()["evidence"])
        flag_bones = set(_flag_bones(req.flags))
        bones = [BoneNote(bone=b.bone, why=b.why, evidence_ids=[e for e in b.evidence_ids if e in known_evidence])
                 for b in advice.bones if b.bone in flag_bones][:6]
        red = has_red_flag(req) or advice.red_flag
        picks = [] if red else [p for p in advice.exercises if p.id in allowed][:4]
        if not red and not picks and allowed:
            picks = fallback.exercises
        refer = advice.refer_text or (fallback.refer_text if red else "")
        return CoachResponse(headline=advice.headline, bones=bones or fallback.bones, outlook=advice.outlook,
                             exercises=picks, red_flag=red, refer_text=refer, source="claude", model=MODEL)

    def ask(self, req: AskRequest, history: list[str] = ()) -> AskResponse:
        flagged = [f for f in req.flags if not req.bone or req.bone in f.bones]
        summary = "; ".join(f"{f.title} (in {f.count} of {f.outOf} repetitions)" for f in flagged[:4]) or "none"
        earlier = f" Related saved session ({_top_finding(history)})" if history else ""
        fallback = AskResponse(source="template", answer=(
            f"Claude isn't connected right now. Findings from this session: {summary}.{earlier} "
            "For questions about pain or playing through an injury, please ask a physiotherapist."))
        if not self.enabled:
            return fallback
        payload = {
            "task": "follow-up question", "question": req.question, "bone": req.bone, "mode": req.mode,
            "age": req.age, "simple_words": req.simple or _kids(req), "lang": LANGS[req.lang],
            "flags": [f.model_dump(exclude_none=True) for f in flagged],
        }
        if history:
            payload["history"] = list(history)
        try:
            text = self._call(payload, schema=False, max_tokens=2000)
        except Exception as exc:
            log.warning("Claude follow-up unavailable (%s); using template", type(exc).__name__)
            return fallback
        return AskResponse(answer=text.strip(), source="claude") if text and text.strip() else fallback
