"""FAISS indexes and the spine-shape vector."""
import numpy as np
import pytest

from spine_service.vectors import SHAPE_DIM, VectorIndex, shape_vector
from tests.fakes import spine_summary


def test_shape_vector_is_fixed_length_and_grows_with_the_curve():
    flat, curved = shape_vector(spine_summary(0.0)), shape_vector(spine_summary(5.0))
    assert flat.shape == curved.shape == (SHAPE_DIM,) and flat.dtype == np.float32
    assert np.linalg.norm(curved) > np.linalg.norm(flat)


def test_shape_vector_tolerates_old_summaries_without_profiles():
    s = spine_summary(3.0)
    s.back_profile, s.trunk_rotation_deg, s.conditions = None, None, []
    assert np.isfinite(shape_vector(s)).all()


@pytest.mark.parametrize("metric", ["l2", "cosine"])
def test_index_add_search_filter_remove_and_reload(tmp_path, metric):
    path = tmp_path / f"{metric}.index"
    idx = VectorIndex(path, dim=3, metric=metric)
    idx.add([1, 2, 3], np.array([[1, 0, 0], [0.9, 0.1, 0], [0, 0, 1]], dtype=np.float32))
    q = np.array([1, 0, 0], dtype=np.float32)
    assert [i for i, _ in idx.search(q, 2)] == [1, 2]
    assert [i for i, _ in idx.search(q, 2, allowed={2, 3})] == [2, 3]
    assert [i for i, _ in idx.search(q, 3, exclude={1})] == [2, 3]
    idx.remove([2])
    again = VectorIndex(path, dim=3, metric=metric)  # persisted on disk
    assert again.ntotal == 2 and [i for i, _ in again.search(q, 1)] == [1]


def test_empty_index_and_rebuild(tmp_path):
    idx = VectorIndex(tmp_path / "e.index", dim=2, metric="l2")
    assert idx.search(np.zeros(2, np.float32), 5) == []
    idx.rebuild([(7, np.ones(2, np.float32)), (8, np.zeros(2, np.float32))])
    assert idx.ntotal == 2 and idx.search(np.zeros(2, np.float32), 1)[0][0] == 8


def test_wrong_dimension_on_disk_starts_fresh(tmp_path):
    VectorIndex(tmp_path / "d.index", dim=2, metric="l2").add([1], np.ones((1, 2), np.float32))
    assert VectorIndex(tmp_path / "d.index", dim=3, metric="l2").ntotal == 0
