"""Explain one existing scan finding using only the region's measured evidence."""
import json
import logging
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from spine_service.coach import Coach
from spine_service.contract import RegionId, Status
from spine_service.status import Thresholds, classify
from spine_service.wording import level_label

MODEL = "claude-haiku-5-5"
log = logging.getLogger(__name__)

# Several scan steps contribute to shoulder and pelvis levels. The summary
# retains the median but doesn't identify which view produced that reading.
OBSERVATIONS = {
    "neck.forward_deg": "forward lean of the head in the side view",
    "upper_back.kyphosis_deg": "the upper-back curve in the side view",
    "lower_back.lordosis_deg": "the lower-back curve in the side view",
    "upper_back.lateral_deg": "the sideways upper-back curve seen from the front or back",
    "lower_back.lateral_deg": "the sideways lower-back curve seen from the front or back",
    "pelvis.tilt_deg": "how far the pelvis tips forward or back in the side view",
    "pelvis.obliquity_deg": "the height difference between the hips",
    "shoulders.height_diff_deg": "the height difference between the shoulders",
}


class ScanFinding(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    region: RegionId
    status: Status
    angles: dict[str, Annotated[float, Field(strict=True, ge=0, le=180)]] = Field(max_length=2)
    quality_ok: bool = Field(strict=True)
    incomplete_scan: bool = Field(strict=True)

    @model_validator(mode="after")
    def check_metrics(self):
        if any(f"{self.region}.{name}" not in OBSERVATIONS for name in self.angles):
            raise ValueError("unexpected measurement for this region")
        return self


class ExplanationText(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    explanation: str = Field(min_length=1, max_length=450)


class ScanExplanation(ExplanationText):
    source: Literal["claude", "template"]


def explain_finding(finding: ScanFinding, thresholds: Thresholds, coach: Coach) -> ScanExplanation:
    if not finding.quality_ok or finding.status == "unknown" or not finding.angles:
        return ScanExplanation(source="template", explanation="This scan could not measure this area clearly.")

    if finding.status == "normal":
        return ScanExplanation(source="template", explanation="This area's measurements fell within the scan's typical range.")

    evidence = []
    for name, value in finding.angles.items():
        key = f"{finding.region}.{name}"
        if classify(value, thresholds[key]) == finding.status:
            evidence.append({"observation": OBSERVATIONS[key], "degrees": value})
    if not evidence:
        return ScanExplanation(source="template", explanation="This area was noted in the scan. See the measurements on its card.")

    measured = " and ".join(item["observation"] for item in evidence)
    fallback = ScanExplanation(source="template", explanation=f"This area was noted because of {measured}. "
                               f"The reading was outside the typical range ({level_label(finding.status).lower()}).")
    if not coach.enabled:
        return fallback
    payload = {"region": finding.region, "status": finding.status, "measurements": evidence,
               "incomplete_scan": finding.incomplete_scan}
    try:
        response = coach.client().messages.create(
            model=MODEL, max_tokens=1024, timeout=20,
            output_config={"effort": "medium", "format": {"type": "json_schema", "schema": {
                "type": "object", "properties": {"explanation": {"type": "string"}},
                "required": ["explanation"], "additionalProperties": False}}},
            system=("Explain the selected webcam posture finding to the person in one or two short sentences. "
                    "The reader is an ordinary person, not a doctor or specialist: use everyday words, talk to them "
                    "as 'you', and use no medical or anatomy terms (for example kyphosis, lordosis, scoliosis, "
                    "thoracic, lumbar, lateral, Cobb angle, threshold); say 'upper back', 'lower back', "
                    "'leans to one side' instead. Plain text only, no markdown. "
                    "Use only the supplied observations: say in plain words what the camera looked at and that "
                    "the reading was outside the usual range for this check, so the area is marked for a closer "
                    "look. The page displays the exact numbers separately; use no numbers. "
                    "Never write 'flag' or 'flagged': say the area 'was noted' or call it a 'finding'. Describe the "
                    "level only as 'check-up recommended' (status check) or 'worth monitoring' (status watch). "
                    "Sound professional and calm, like a careful clinician speaking to a patient. "
                    "An incomplete scan means other steps may be missing. Do not infer disease, injury, pain, "
                    "causes, future risk, direction or side beyond the evidence, or give medical advice."),
            messages=[{"role": "user", "content": json.dumps(payload)}],
        )
        if response.stop_reason == "end_turn":
            raw = next(block.text for block in response.content if block.type == "text")
            parsed = ExplanationText.model_validate_json(raw)
            if not any(char.isdigit() for char in parsed.explanation):
                return ScanExplanation(explanation=parsed.explanation, source="claude")
    except Exception as exc:
        log.warning("Scan explanation unavailable (%s)", type(exc).__name__)
    return fallback
