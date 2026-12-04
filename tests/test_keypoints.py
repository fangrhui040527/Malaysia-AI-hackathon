import numpy as np
import pytest

from spine_service.keypoints import BODY_INDEX, NUM_KEYPOINTS, SPINE_CHAIN, pick_side, to_named
from tests.helpers import make_raw, straight_spine, upright_body


def test_spine_chain_filled_and_valid():
    assert len(SPINE_CHAIN) >= 5
    assert len(set(SPINE_CHAIN)) == len(SPINE_CHAIN)
    assert all(0 <= i < NUM_KEYPOINTS for i in SPINE_CHAIN)
    assert set(SPINE_CHAIN).isdisjoint(BODY_INDEX.values())


def test_to_named_maps_points():
    kp = to_named(*make_raw(upright_body(), straight_spine()))
    assert kp.points["shoulder_l"] == (80.0, 100.0)
    assert kp.spine[0] == pytest.approx((100.0, 100.0))
    assert kp.spine[-1] == pytest.approx((100.0, 300.0))
    assert len(kp.spine_scores) == len(SPINE_CHAIN)


def test_to_named_rejects_wrong_count():
    with pytest.raises(ValueError):
        to_named(np.zeros((5, 2)), np.zeros(5))


def test_pick_side_uses_higher_score():
    kpts, scores = make_raw({**upright_body(), "ear_r": (130.0, 60.0)}, straight_spine())
    scores[BODY_INDEX["ear_l"]] = 0.1
    assert pick_side(to_named(kpts, scores), "ear") == (130.0, 60.0)


def test_verified_spine_order_excludes_head_and_runs_neck_to_hip():
    raw = np.zeros((37, 2))
    raw[[18, 30, 29, 28, 27, 26, 19], 1] = [10, 20, 30, 40, 50, 60, 70]
    assert [p[1] for p in to_named(raw, np.ones(37)).spine] == [10, 20, 30, 40, 50, 60, 70]


@pytest.mark.parametrize("kind", ["nan_point", "nan_score", "short_score", "extra_dimension", "negative_score"])
def test_invalid_raw_keypoints_rejected(kind):
    k, s = make_raw(upright_body(), straight_spine())
    if kind == "nan_point": k[18, 0] = np.nan
    if kind == "nan_score": s[18] = np.nan
    if kind == "short_score": s = s[:-1]
    if kind == "extra_dimension": k = np.c_[k, np.zeros(37)]
    if kind == "negative_score": s[18] = -1
    with pytest.raises(ValueError):
        to_named(k, s)
