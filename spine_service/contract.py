"""SpinalStatus contract v1.0. After freeze: add fields only, never rename."""
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

SessionId = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=128)]


class ContractModel(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)

Step = Literal[
    "front_stance", "side_stance", "back_stance",
    "forward_bend", "shoulder_abduction", "walking",
    "summary",
]
MEASURE_STEPS: tuple[Step, ...] = (
    "front_stance", "side_stance", "back_stance",
    "forward_bend", "shoulder_abduction", "walking",
)
RegionId = Literal["neck", "upper_back", "lower_back", "pelvis", "shoulders"]
REGION_IDS: tuple[RegionId, ...] = ("neck", "upper_back", "lower_back", "pelvis", "shoulders")
Status = Literal["normal", "watch", "check", "unknown"]


class Quality(ContractModel):
    ok: bool
    confidence: float = Field(ge=0.0, le=1.0)
    issues: list[str] = Field(default_factory=list)


class ModelInfo(ContractModel):
    name: str
    version: str


class Region(ContractModel):
    id: RegionId
    angles: dict[str, float]
    status: Status
    confidence: float = Field(ge=0.0, le=1.0)


ConditionId = Literal["scoliosis", "kyphosis", "hyperlordosis", "flat_back", "forward_head", "pelvic_tilt"]
CONDITION_IDS: tuple[ConditionId, ...] = (
    "scoliosis", "kyphosis", "hyperlordosis", "flat_back", "forward_head", "pelvic_tilt",
)
Level = Literal["low", "possible", "likely", "unknown"]
CurveApex = Literal["upper_back", "mid_back", "lower_back"]


class Curve(ContractModel):
    """One sideways curve seen from behind. Camera estimate, not an X-ray Cobb angle."""
    apex: CurveApex
    direction: Literal["left", "right"]  # side the curve bulges toward, the person's own left/right
    angle_deg: float = Field(ge=0.0, le=180.0)
    apex_index: int = Field(ge=0, le=6)  # index into back_profile
    end_segments: tuple[int, int]  # most-tilted segments above/below the apex (segment i joins points i, i+1)


class Condition(ContractModel):
    id: ConditionId
    level: Level
    angle_deg: float | None = Field(default=None, ge=0.0, le=180.0)
    pattern: Literal["straight", "c_curve", "s_curve"] | None = None
    curves: list[Curve] = Field(default_factory=list)
    evidence: list[str] = Field(default_factory=list)


class SpinalStatus(ContractModel):
    schema_version: Literal["1.0"] = "1.0"
    session_id: SessionId
    step: Step
    timestamp_ms: int = Field(ge=0, strict=True)
    quality: Quality
    model: ModelInfo
    regions: list[Region]
    bones: dict[str, tuple[float, float, float]]
    # Added for scoliosis screening; optional so v1.0 producers stay valid.
    # back_profile: back-view spine points neck -> hip, % of trunk length, x = toward the person's right.
    back_profile: list[tuple[float, float]] | None = Field(default=None, min_length=7, max_length=7)
    # Forward-bend rib-hump estimate from the browser's body outline; + = the person's right side higher.
    trunk_rotation_deg: float | None = Field(default=None, ge=-45.0, le=45.0)
    conditions: list[Condition] = Field(default_factory=list)

    @field_validator("regions")
    @classmethod
    def unique_regions(cls, regions):
        if len({r.id for r in regions}) != len(regions):
            raise ValueError("duplicate regions")
        return regions
