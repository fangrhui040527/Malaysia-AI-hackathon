import pytest

from spine_service.smoother import AngleSmoother


def test_first_value_passes_through_then_ema():
    s = AngleSmoother(alpha=0.4)
    assert s.smooth("a", "side_stance", {"k": 0.0}) == {"k": 0.0}
    assert s.smooth("a", "side_stance", {"k": 10.0}) == {"k": pytest.approx(4.0)}


def test_step_change_resets():
    s = AngleSmoother(alpha=0.4)
    s.smooth("a", "side_stance", {"k": 0.0})
    assert s.smooth("a", "front_stance", {"k": 10.0}) == {"k": 10.0}


def test_sessions_independent():
    s = AngleSmoother(alpha=0.4)
    s.smooth("a", "side_stance", {"k": 0.0})
    assert s.smooth("b", "side_stance", {"k": 10.0}) == {"k": 10.0}


def test_reset_forgets_tracking_history():
    s = AngleSmoother()
    s.smooth("a", "side_stance", {"k": 0})
    s.reset("a")
    assert s.smooth("a", "side_stance", {"k": 10}) == {"k": 10}


def test_bounded_sessions_evict_oldest_history():
    s = AngleSmoother(max_sessions=2)
    for session in ["a", "b", "c"]:
        s.smooth(session, "side_stance", {"k": 0})
    assert s.smooth("a", "side_stance", {"k": 10}) == {"k": 10}


@pytest.mark.parametrize("alpha", [0, -1, 1.1, float("nan")])
def test_invalid_smoothing_weight_rejected(alpha):
    with pytest.raises(ValueError):
        AngleSmoother(alpha=alpha)
