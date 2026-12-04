import math

import pytest

from spine_service.angles import compute_angles, region_confidence
from spine_service.contract import REGION_IDS
from spine_service.keypoints import BODY_INDEX, SPINE_CHAIN, to_named
from tests.helpers import make_raw, straight_spine, upright_body


def kp_of(body=None, spine=None, score=0.9):
    return to_named(*make_raw(body or upright_body(), spine or straight_spine(), score))


def test_side_upright_all_zero():
    a = compute_angles(kp_of(), "side_stance")
    assert set(a) == set(REGION_IDS)
    assert a["neck"]["forward_deg"] == pytest.approx(0, abs=1e-6)
    assert a["upper_back"]["kyphosis_deg"] == pytest.approx(0, abs=1e-6)
    assert a["lower_back"]["lordosis_deg"] == pytest.approx(0, abs=1e-4)
    assert a["pelvis"]["tilt_deg"] == pytest.approx(0, abs=1e-6)
    assert a["shoulders"] == {}


def test_forward_head_45():
    body = {**upright_body(), "ear_l": (130.0, 70.0), "ear_r": (130.0, 70.0)}
    a = compute_angles(kp_of(body=body), "side_stance")
    assert a["neck"]["forward_deg"] == pytest.approx(45)


def test_upper_back_bend_detected():
    n = len(SPINE_CHAIN)
    spacing = 200 / (n - 1)
    spine = [(100.0 if i <= 1 else 100.0 + (i - 1) * 10.0, 100.0 + i * spacing) for i in range(n)]
    a = compute_angles(kp_of(spine=spine), "side_stance")
    assert a["upper_back"]["kyphosis_deg"] == pytest.approx(math.degrees(math.atan2(10, spacing)), abs=0.01)
    assert a["lower_back"]["lordosis_deg"] == pytest.approx(0, abs=1e-4)  # float32 coordinate quantization


def test_front_shoulder_and_pelvis_level():
    body = {**upright_body(), "shoulder_r": (120.0, 110.0)}
    a = compute_angles(kp_of(body=body), "front_stance")
    assert a["shoulders"]["height_diff_deg"] == pytest.approx(math.degrees(math.atan2(10, 40)))
    assert a["pelvis"]["obliquity_deg"] == pytest.approx(0)
    assert "lateral_deg" in a["upper_back"] and "lateral_deg" in a["lower_back"]
    assert a["neck"] == {}


def test_walking_only_levels():
    a = compute_angles(kp_of(), "walking")
    assert set(a["shoulders"]) == {"height_diff_deg"}
    assert set(a["pelvis"]) == {"obliquity_deg"}
    assert a["upper_back"] == {} and a["lower_back"] == {} and a["neck"] == {}


def test_short_spine_raises(monkeypatch):
    import spine_service.angles as angles_mod
    monkeypatch.setattr(angles_mod, "MIN_SPINE_POINTS", len(SPINE_CHAIN) + 1)
    with pytest.raises(ValueError):
        angles_mod.compute_angles(kp_of(), "side_stance")


def test_region_confidence_is_min_of_used_scores():
    kpts, scores = make_raw(upright_body(), straight_spine())
    scores[BODY_INDEX["shoulder_r"]] = 0.4
    kp = to_named(kpts, scores)
    assert region_confidence(kp, "shoulders") == pytest.approx(0.4)
    assert region_confidence(kp, "neck") == pytest.approx(0.9)


def test_side_pelvis_confidence_includes_both_segment_endpoints():
    k, scores = make_raw(upright_body(), straight_spine())
    scores[SPINE_CHAIN[-2]] = .2
    assert region_confidence(to_named(k, scores), "pelvis", "side_stance") == pytest.approx(.2)


def test_summary_is_not_a_measurement_step():
    with pytest.raises(ValueError, match="step"):
        compute_angles(kp_of(), "summary")
