import numpy as np
import pytest

from spine_service.estimator import SpinePoseRunner, select_person


def test_model_missing_fails_before_network_access(tmp_path):
    with pytest.raises(FileNotFoundError, match="setup_model"):
        SpinePoseRunner(model_path=tmp_path / "absent.onnx")


def test_selects_highest_confidence_person():
    points = np.stack([np.ones((37, 2)), np.full((37, 2), 7.0)])
    scores = np.stack([np.full(37, .4), np.full(37, .9)])
    k, s = select_person(points, scores)
    np.testing.assert_array_equal(k, np.full((37, 2), 7))
    assert s.min() == pytest.approx(.9)


def test_single_person_shape_and_empty_detection():
    assert select_person(np.empty((0, 37, 2)), np.empty((0, 37))) is None
    k, s = select_person(np.ones((37, 2)), np.full(37, .8))
    assert k.shape == (37, 2) and s.shape == (37,)


@pytest.mark.parametrize("points,scores", [
    (np.zeros((36, 2)), np.ones(36)),
    (np.zeros((37, 3)), np.ones(37)),
    (np.zeros((37, 2)), np.ones(36)),
    (np.full((37, 2), np.nan), np.ones(37)),
])
def test_malformed_model_output_rejected(points, scores):
    with pytest.raises(ValueError):
        select_person(points, scores)


def test_simcc_peak_scores_are_bounded_for_contract():
    # Real checkpoint returned 0.70..1.51, not calibrated probabilities.
    k, scores = select_person(np.ones((37, 2)), np.linspace(-.1, 1.51, 37))
    assert scores.min() == 0 and scores.max() == 1
