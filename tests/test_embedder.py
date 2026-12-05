"""The real local embedder; skipped until scripts.setup_embedder has downloaded it."""
import numpy as np
import pytest

from spine_service.embedder import DEFAULT_DIR, load_embedder

embedder = load_embedder(DEFAULT_DIR)
pytestmark = pytest.mark.skipif(embedder is None, reason="run python -m scripts.setup_embedder")


def test_vectors_are_unit_length():
    v = embedder.embed(["Spine scan: no clear sideways curve.", "a"])
    assert v.shape == (2, 384) and np.allclose(np.linalg.norm(v, axis=1), 1, atol=1e-5)


def test_similar_meaning_scores_higher():
    query, curve, knee = embedder.embed([
        "scans with a curve bending to the right in the upper back",
        "Scoliosis: likely. S-shaped curve bulging to the right, centred on the upper back: about 24 degrees.",
        "Body check (badminton): knee caved in on 7 of 10 lunges.",
    ])
    assert query @ curve > query @ knee


def test_missing_model_means_search_is_off(tmp_path):
    assert load_embedder(tmp_path) is None
