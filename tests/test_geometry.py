import pytest

from spine_service.geometry import (
    angle_from_horizontal, angle_from_vertical, bend_deg, resample_chain, signed_level_deg,
)


def test_vertical_zero_when_top_straight_above():
    assert angle_from_vertical((0, 0), (0, 10)) == pytest.approx(0)


def test_vertical_signed_45():
    assert angle_from_vertical((10, 0), (0, 10)) == pytest.approx(45)
    assert angle_from_vertical((-10, 0), (0, 10)) == pytest.approx(-45)


def test_horizontal_unsigned():
    assert angle_from_horizontal((0, 0), (10, 0)) == pytest.approx(0)
    assert angle_from_horizontal((0, 0), (10, 10)) == pytest.approx(45)
    assert angle_from_horizontal((10, 10), (0, 0)) == pytest.approx(45)
    assert angle_from_horizontal((0, 0), (10, -10)) == pytest.approx(45)


def test_signed_level():
    assert signed_level_deg((0, 10), (10, 0)) == pytest.approx(45)   # right point higher
    assert signed_level_deg((10, 0), (0, 10)) == pytest.approx(45)   # order-independent
    assert signed_level_deg((0, 0), (10, 10)) == pytest.approx(-45)


def test_bend_straight_is_zero():
    assert bend_deg([(0, 0), (0, 5), (0, 10)]) == pytest.approx(0, abs=1e-6)


def test_bend_right_angle():
    assert bend_deg([(0, 0), (0, 10), (10, 10)]) == pytest.approx(90)


def test_bend_needs_three_points():
    with pytest.raises(ValueError):
        bend_deg([(0, 0), (0, 1)])


def test_resample_even_spacing():
    pts = resample_chain([(0, 0), (0, 10)], 3)
    assert pts == [pytest.approx((0, 0)), pytest.approx((0, 5)), pytest.approx((0, 10))]


def test_resample_degenerate_raises():
    with pytest.raises(ValueError):
        resample_chain([(1, 1), (1, 1)], 5)


@pytest.mark.parametrize("fn", [angle_from_vertical, angle_from_horizontal, signed_level_deg])
def test_coincident_landmarks_are_not_zero_angles(fn):
    with pytest.raises(ValueError):
        fn((1, 1), (1, 1))


@pytest.mark.parametrize("chain,n", [([], 5), ([(0, 0)], 5), ([(0, 0), (1, 1)], 1),
    ([(0, 0), (float("nan"), 1)], 3)])
def test_invalid_chain_rejected(chain, n):
    with pytest.raises(ValueError):
        resample_chain(chain, n)


def test_duplicate_interior_points_resample_cleanly():
    assert resample_chain([(0, 0), (0, 5), (0, 5), (0, 10)], 3) == [(0, 0), (0, 5), (0, 10)]
