import numpy as np
import pytest

from spine_service.contract import SpinalStatus
from spine_service.pipeline import Pipeline
from spine_service.status import DEFAULT_THRESHOLDS, load_thresholds
from tests.helpers import make_raw, straight_spine, upright_body

IMG = np.zeros((480, 640, 3), dtype=np.uint8)
TH = load_thresholds(DEFAULT_THRESHOLDS)


def regions(s: SpinalStatus):
    return {r.id: r for r in s.regions}


def test_upright_side_stance():
    p = Pipeline(lambda img: make_raw(upright_body(), straight_spine()), TH)
    s = p.process(IMG, "s1", "side_stance", 123)
    SpinalStatus.model_validate_json(s.model_dump_json())
    r = regions(s)
    assert s.quality.ok and s.step == "side_stance" and s.timestamp_ms == 123
    assert r["neck"].status == "normal" and "forward_deg" in r["neck"].angles
    assert r["shoulders"].status == "unknown" and r["shoulders"].confidence == 0.0
    assert "L5" in s.bones and "C1" in s.bones


def test_back_stance_reports_the_spine_profile_for_curve_screening():
    curved = [(100, 100), (106, 133), (110, 167), (111, 200), (110, 233), (106, 267), (100, 300)]
    p = Pipeline(lambda img: make_raw(upright_body(), curved), TH)
    s = p.process(IMG, "s1", "back_stance", 1)
    assert s.back_profile is not None and len(s.back_profile) == 7
    assert s.back_profile[3][0] > 0  # bulges to image right = the person's right, seen from behind
    assert p.process(IMG, "s1", "side_stance", 2).back_profile is None


@pytest.mark.parametrize("step,top_x,expected", [
    ("side_bend_left", 60.0, -11.31),   # seen from behind, the neck moves to image left = the person's left
    ("side_bend_right", 140.0, 11.31),
])
def test_side_bend_frames_report_the_signed_lean(step, top_x, expected):
    p = Pipeline(lambda img: make_raw(upright_body(), straight_spine(top=(top_x, 100.0))), TH)
    s = p.process(IMG, "s1", step, 1)
    assert s.quality.ok and s.side_bend_deg == pytest.approx(expected, abs=0.01)
    assert all(not r.angles for r in s.regions)  # no region metrics while bending
    assert p.process(IMG, "s1", "back_stance", 2).side_bend_deg is None


def test_rib_hump_estimate_is_kept_on_forward_bend_only():
    p = Pipeline(lambda img: make_raw(upright_body(), straight_spine()), TH)
    assert p.process(IMG, "s1", "forward_bend", 1, trunk_rotation_deg=4.0).trunk_rotation_deg == 4.0
    assert p.process(IMG, "s1", "back_stance", 2, trunk_rotation_deg=4.0).trunk_rotation_deg is None
    assert Pipeline(lambda img: None, TH).process(IMG, "s1", "forward_bend", 3, trunk_rotation_deg=4.0) \
        .trunk_rotation_deg == 4.0


def test_no_person_all_unknown():
    s = Pipeline(lambda img: None, TH).process(IMG, "s1", "side_stance", 1)
    assert not s.quality.ok and s.quality.issues == ["no_person"]
    assert all(r.status == "unknown" and r.angles == {} for r in s.regions)
    assert s.bones == {}


def test_low_quality_all_unknown():
    p = Pipeline(lambda img: make_raw(upright_body(), straight_spine(), score=0.2), TH)
    s = p.process(IMG, "s1", "front_stance", 1)
    assert not s.quality.ok
    assert all(r.status == "unknown" for r in s.regions)


def test_front_shoulder_tilt_flags():
    body = {**upright_body(), "shoulder_r": (120.0, 110.0)}  # ~14 deg
    p = Pipeline(lambda img: make_raw(body, straight_spine()), TH)
    s = p.process(IMG, "s1", "front_stance", 1)
    assert regions(s)["shoulders"].status == "check"
    assert "shoulder_girdle" in s.bones


@pytest.mark.parametrize("kind", ["nan", "collapsed", "bad_shape"])
def test_unusable_model_geometry_returns_unknown(kind):
    k, s = make_raw(upright_body(), straight_spine())
    if kind == "nan": k[:] = np.nan
    if kind == "collapsed": k[:] = 100
    if kind == "bad_shape": k = k[:-1]
    result = Pipeline(lambda _: (k, s), TH).process(IMG, "s", "side_stance", 0)
    assert not result.quality.ok and result.bones == {}
    assert all(r.status == "unknown" and not r.angles for r in result.regions)


def test_tracking_loss_discards_old_smoothed_pose():
    raw = [make_raw(upright_body(), straight_spine()), None,
           make_raw({**upright_body(), "ear_l": (130, 70), "ear_r": (130, 70)}, straight_spine())]
    p = Pipeline(lambda _: raw.pop(0), TH)
    p.process(IMG, "s", "side_stance", 0)
    p.process(IMG, "s", "side_stance", 1)
    result = p.process(IMG, "s", "side_stance", 2)
    assert regions(result)["neck"].angles["forward_deg"] == 45


def test_missing_ears_do_not_produce_confident_head_angle():
    from spine_service.keypoints import BODY_INDEX
    k, s = make_raw(upright_body(), straight_spine())
    s[BODY_INDEX["ear_l"]] = s[BODY_INDEX["ear_r"]] = .05
    result = Pipeline(lambda _: (k, s), TH).process(IMG, "s", "side_stance", 0)
    assert not result.quality.ok and all(r.status == "unknown" for r in result.regions)


def test_occluded_nose_cannot_reverse_signed_side_pose():
    from spine_service.keypoints import BODY_INDEX
    k, s = make_raw({**upright_body(), "nose": (20, 50)}, straight_spine(bottom=(130, 300)))
    s[BODY_INDEX["nose"]] = 0
    pipeline = Pipeline(lambda _: (k, s), TH)
    result = pipeline.process(IMG, "s", "side_stance", 0)
    assert not result.quality.ok and "low_confidence:nose" in result.quality.issues
    assert not result.bones and all(not r.angles for r in result.regions)
    assert pipeline.process(IMG, "s", "front_stance", 1).quality.ok
