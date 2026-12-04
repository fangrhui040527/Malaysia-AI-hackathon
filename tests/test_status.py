import pytest

from spine_service.angles import compute_angles
from spine_service.contract import MEASURE_STEPS
from spine_service.keypoints import BODY_INDEX, SPINE_CHAIN, to_named
from spine_service.status import DEFAULT_THRESHOLDS, classify, load_thresholds, quality_gate, region_status
from tests.helpers import make_raw, straight_spine, upright_body

RULE = {"normal": [0, 10], "watch": [10, 20]}


def test_classify_bands():
    assert classify(5, RULE) == "normal"
    assert classify(10, RULE) == "normal"
    assert classify(15, RULE) == "watch"
    assert classify(25, RULE) == "check"


def test_region_status_worst_wins_and_empty_unknown():
    th = {"x.a": RULE, "x.b": RULE}
    assert region_status("x", {"a": 5, "b": 25}, th) == "check"
    assert region_status("x", {"a": 5, "b": 15}, th) == "watch"
    assert region_status("x", {}, th) == "unknown"


def test_config_covers_every_metric():
    th = load_thresholds(DEFAULT_THRESHOLDS)
    assert "_note" not in th
    kp = to_named(*make_raw(upright_body(), straight_spine()))
    for step in MEASURE_STEPS:
        for region, metrics in compute_angles(kp, step).items():
            for m in metrics:
                assert f"{region}.{m}" in th, f"missing threshold {region}.{m}"


def test_quality_ok():
    q = quality_gate(to_named(*make_raw(upright_body(), straight_spine())))
    assert q.ok and q.issues == [] and q.confidence == pytest.approx(0.9)


def test_quality_low_spine_score_fails():
    kpts, scores = make_raw(upright_body(), straight_spine())
    scores[SPINE_CHAIN[2]] = 0.1
    q = quality_gate(to_named(kpts, scores))
    assert not q.ok and "low_confidence:spine" in q.issues


def test_quality_low_hip_fails():
    kpts, scores = make_raw(upright_body(), straight_spine())
    scores[BODY_INDEX["hip_l"]] = 0.1
    q = quality_gate(to_named(kpts, scores))
    assert "low_confidence:hip_l" in q.issues


def test_quality_low_mean_fails():
    q = quality_gate(to_named(*make_raw(upright_body(), straight_spine(), score=0.4)))
    assert not q.ok and "low_mean_confidence" in q.issues


@pytest.mark.parametrize("value", [float("nan"), float("inf"), -1])
def test_invalid_measurement_is_unknown(value):
    assert classify(value, RULE) == "unknown"


def test_neck_needs_a_visible_ear_on_side_step():
    k, s = make_raw(upright_body(), straight_spine())
    s[BODY_INDEX["ear_l"]] = s[BODY_INDEX["ear_r"]] = .05
    q = quality_gate(to_named(k, s), "side_stance")
    assert not q.ok and "low_confidence:ear" in q.issues


def test_incomplete_threshold_config_rejected_at_load(tmp_path):
    path = tmp_path / "thresholds.json"
    path.write_text('{"neck.forward_deg":{"normal":[10,0],"watch":[10,20]}}')
    with pytest.raises(ValueError):
        load_thresholds(path)


def test_invalid_metric_cannot_hide_behind_normal_neighbor():
    assert region_status("x", {"a": 5, "b": float("nan")}, {"x.a": RULE, "x.b": RULE}) == "unknown"
