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


class SpinalStatus(ContractModel):
    schema_version: Literal["1.0"] = "1.0"
    session_id: SessionId
    step: Step
    timestamp_ms: int = Field(ge=0, strict=True)
    quality: Quality
    model: ModelInfo
    regions: list[Region]
    bones: dict[str, tuple[float, float, float]]

    @field_validator("regions")
    @classmethod
    def unique_regions(cls, regions):
        if len({r.id for r in regions}) != len(regions):
            raise ValueError("duplicate regions")
        return regions
