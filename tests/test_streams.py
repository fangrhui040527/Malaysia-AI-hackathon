import json
import pytest

from spine_service.contract import SpinalStatus
from spine_service.streams import validate_stream, calibration_report, compare_repeats
from tests.test_contract import DOC_EXAMPLE


def write_frames(path, values):
    path.write_text("\n".join(json.dumps(v) for v in values) + "\n", encoding="utf-8")


def test_validator_checks_count_and_schema(tmp_path):
    path = tmp_path / "scan.jsonl"
    write_frames(path, [DOC_EXAMPLE] * 100)
    assert validate_stream(path) == {"frames": 100, "quality_ok": 100}
    write_frames(path, [DOC_EXAMPLE])
    with pytest.raises(ValueError, match="100"):
        validate_stream(path)


def test_validator_rejects_flagged_failed_quality(tmp_path):
    path = tmp_path / "bad.jsonl"
    write_frames(path, [{**DOC_EXAMPLE, "quality": {"ok": False, "confidence": .1, "issues": ["occluded"]}}] * 100)
    with pytest.raises(ValueError, match="unknown"):
        validate_stream(path)


def test_calibration_groups_by_session_and_keeps_repeats_separate():
    a = SpinalStatus.model_validate(DOC_EXAMPLE)
    b = a.model_copy(deep=True)
    b.session_id = "repeat2"
    b.regions[0].angles["forward_deg"] = 18.2
    report = calibration_report([a, b])
    assert report["neck.forward_deg"]["session_medians"] == {"demo-persona-01": 14.2, "repeat2": 18.2}
    compared = compare_repeats([a], [b])
    assert compared["neck.forward_deg"]["difference_deg"] == pytest.approx(4)
    assert compared["neck.forward_deg"]["pass"] is False


def test_empty_calibration_fails_instead_of_claiming_success():
    with pytest.raises(ValueError):
        calibration_report([])
