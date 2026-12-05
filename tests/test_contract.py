import pytest
from pydantic import ValidationError

from spine_service.contract import REGION_IDS, MEASURE_STEPS, SCAN_STEPS, SpinalStatus

DOC_EXAMPLE = {
    "schema_version": "1.0",
    "session_id": "demo-persona-01",
    "step": "side_stance",
    "timestamp_ms": 1764748800000,
    "quality": {"ok": True, "confidence": 0.86, "issues": []},
    "model": {"name": "dinov3-vits16plus-spine", "version": "phaseB-0412"},
    "regions": [
        {"id": "neck", "angles": {"forward_deg": 14.2}, "status": "watch", "confidence": 0.81},
        {"id": "upper_back", "angles": {"kyphosis_deg": 41.0, "lateral_deg": 1.8}, "status": "normal", "confidence": 0.78},
        {"id": "lower_back", "angles": {"lordosis_deg": 38.5, "lateral_deg": 2.1}, "status": "normal", "confidence": 0.74},
        {"id": "pelvis", "angles": {"tilt_deg": 9.0, "obliquity_deg": 1.2}, "status": "normal", "confidence": 0.83},
        {"id": "shoulders", "angles": {"height_diff_deg": 3.4}, "status": "watch", "confidence": 0.88},
    ],
    "bones": {"T1": [0.0, 1.2, 0.3], "T2": [0.0, 1.5, 0.3]},
}


def test_design_doc_example_parses():
    s = SpinalStatus.model_validate(DOC_EXAMPLE)
    assert s.regions[0].status == "watch"
    assert s.bones["T1"] == (0.0, 1.2, 0.3)


def test_round_trip_json():
    s = SpinalStatus.model_validate(DOC_EXAMPLE)
    assert SpinalStatus.model_validate_json(s.model_dump_json()) == s


def test_rejects_unknown_status():
    bad = {**DOC_EXAMPLE, "regions": [{**DOC_EXAMPLE["regions"][0], "status": "bad"}]}
    with pytest.raises(ValidationError):
        SpinalStatus.model_validate(bad)


def test_rejects_wrong_schema_version():
    with pytest.raises(ValidationError):
        SpinalStatus.model_validate({**DOC_EXAMPLE, "schema_version": "2.0"})


def test_constants():
    assert REGION_IDS == ("neck", "upper_back", "lower_back", "pelvis", "shoulders")
    assert len(MEASURE_STEPS) == 8 and "summary" not in MEASURE_STEPS
    # The guided scan: the side bends replaced the forward bend, which the service still accepts.
    assert SCAN_STEPS == ("front_stance", "side_stance", "back_stance", "side_bend_left", "side_bend_right",
                          "shoulder_abduction", "walking")
    assert set(SCAN_STEPS) < set(MEASURE_STEPS) and "forward_bend" in MEASURE_STEPS


@pytest.mark.parametrize("value", [float("nan"), float("inf"), -float("inf")])
def test_nonfinite_angles_rejected(value):
    bad = {**DOC_EXAMPLE, "regions": [{**DOC_EXAMPLE["regions"][0], "angles": {"forward_deg": value}}]}
    with pytest.raises(ValidationError):
        SpinalStatus.model_validate(bad)


@pytest.mark.parametrize("field,value", [("session_id", ""), ("session_id", "   "), ("timestamp_ms", -1)])
def test_invalid_frame_identity_rejected(field, value):
    with pytest.raises(ValidationError):
        SpinalStatus.model_validate({**DOC_EXAMPLE, field: value})


def test_duplicate_regions_rejected():
    with pytest.raises(ValidationError):
        SpinalStatus.model_validate({**DOC_EXAMPLE, "regions": [DOC_EXAMPLE["regions"][0]] * 2})
