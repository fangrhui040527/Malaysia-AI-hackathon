"""Back-view sideways curve: profile, C/S pattern, direction, apex, Cobb-style estimate."""
import math

import pytest

from spine_service.scoliosis import back_profile, find_curves


def spine_from_tilts(tilts_deg, seg=40.0, top=(200.0, 100.0)):
    """Back-view image points, top -> bottom; positive tilt moves right (person's right) going down."""
    pts = [top]
    for t in tilts_deg:
        x, y = pts[-1]
        pts.append((x + seg * math.sin(math.radians(t)), y + seg * math.cos(math.radians(t))))
    return pts


def lean(points, deg=12.0):
    """Rotate the whole chain about its top point: the person leans, the spine shape is unchanged."""
    (cx, cy), a = points[0], math.radians(deg)
    return [(cx + (x - cx) * math.cos(a) - (y - cy) * math.sin(a),
             cy + (x - cx) * math.sin(a) + (y - cy) * math.cos(a)) for x, y in points]


def test_profile_is_trunk_normalised_and_signed_to_the_persons_right():
    prof = back_profile(spine_from_tilts([10, 6, 2, -2, -6, -10]))
    assert len(prof) == 7
    assert prof[0] == pytest.approx((0.0, 0.0)) and prof[-1] == pytest.approx((0.0, 100.0))
    assert all(x > 0 for x, _ in prof[1:-1])  # bulges right in a back view
    assert [y for _, y in prof] == sorted(y for _, y in prof)


def test_profile_ignores_whole_body_lean():
    leaning = lean(spine_from_tilts([10, 6, 2, -2, -6, -10]))
    upright = back_profile(spine_from_tilts([10, 6, 2, -2, -6, -10]))
    for a, b in zip(back_profile(leaning), upright):
        assert a == pytest.approx(b, abs=0.05)


def test_straight_spine_has_no_curve():
    result = find_curves(back_profile(spine_from_tilts([0] * 6)))
    assert result.pattern == "straight" and result.curves == [] and result.angle_deg == 0


def test_small_jitter_stays_straight():
    result = find_curves(back_profile(spine_from_tilts([1, -1, 1, -1, 1, -1])))
    assert result.pattern == "straight"


def test_c_curve_angle_direction_and_apex():
    result = find_curves(back_profile(spine_from_tilts([10, 6, 2, -2, -6, -10])))
    assert result.pattern == "c_curve"
    (curve,) = result.curves
    assert curve.direction == "right" and curve.apex == "mid_back" and curve.apex_index == 3
    assert curve.angle_deg == pytest.approx(20.0, abs=0.01)
    assert curve.end_segments == (0, 5)
    assert result.angle_deg == pytest.approx(20.0, abs=0.01)


def test_mirrored_curve_flips_direction_only():
    result = find_curves(back_profile(spine_from_tilts([-10, -6, -2, 2, 6, 10])))
    (curve,) = result.curves
    assert curve.direction == "left" and curve.angle_deg == pytest.approx(20.0, abs=0.01)


def test_upper_c_curve_apex():
    result = find_curves(back_profile(spine_from_tilts([14, 4, -6, -6, -4, -2])))
    (curve,) = result.curves
    assert curve.apex == "upper_back" and curve.direction == "right"
    assert curve.angle_deg == pytest.approx(20.0, abs=0.01)


def test_s_curve_has_two_opposite_curves():
    result = find_curves(back_profile(spine_from_tilts([12, 4, -12, -12, 4, 12])))
    assert result.pattern == "s_curve"
    upper, lower = result.curves
    assert (upper.direction, upper.apex) == ("right", "upper_back")
    assert (lower.direction, lower.apex) == ("left", "lower_back")
    assert upper.angle_deg == pytest.approx(24.0, abs=0.01)
    assert lower.angle_deg == pytest.approx(24.0, abs=0.01)
    assert result.angle_deg == pytest.approx(24.0, abs=0.01)


def test_cobb_estimate_is_unchanged_by_body_lean():
    tilts = [12, 4, -12, -12, 4, 12]
    leaning = lean(spine_from_tilts(tilts), -8.0)
    a, b = find_curves(back_profile(leaning)), find_curves(back_profile(spine_from_tilts(tilts)))
    assert [c.angle_deg for c in a.curves] == pytest.approx([c.angle_deg for c in b.curves], abs=0.01)


@pytest.mark.parametrize("bad", [[(0, 0)] * 7, [(0, 0), (1, 1)], [(0, float("nan"))] * 7])
def test_unusable_chains_raise(bad):
    with pytest.raises(ValueError):
        back_profile(bad)
