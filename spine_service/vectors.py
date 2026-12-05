"""FAISS indexes (exact search) and the spine-shape vector.

Each index is saved next to the SQLite file and can be rebuilt from the store's `vectors` table, so a lost or
stale index file never loses data."""
import threading
from pathlib import Path

import faiss
import numpy as np

from spine_service.bones import SPINE_BONES
from spine_service.contract import SpinalStatus

# Fixed scales (not fitted to data, so vectors stay comparable as the store grows).
BONE_SCALE = 10.0     # degrees per unit for each bone's forward/back (x) and sideways (z) rotation
ANGLE_SCALE = 30.0    # degrees per unit for region angles
PROFILE_SCALE = 5.0   # % of trunk length per unit for the back-view sideways offsets
ROTATION_SCALE = 10.0
SHAPE_METRICS = ("neck.forward_deg", "upper_back.kyphosis_deg", "upper_back.lateral_deg", "lower_back.lordosis_deg",
                 "lower_back.lateral_deg", "pelvis.tilt_deg", "pelvis.obliquity_deg", "shoulders.height_diff_deg")
SHAPE_DIM = len(SPINE_BONES) * 2 + len(SHAPE_METRICS) + 7 + 1


def shape_vector(summary: SpinalStatus) -> np.ndarray:
    """Spine shape as numbers; missing measurements count as 0 (no deviation)."""
    bones = [v for b in SPINE_BONES for v in (summary.bones.get(b, (0, 0, 0))[0], summary.bones.get(b, (0, 0, 0))[2])]
    angles = {f"{r.id}.{m}": v for r in summary.regions for m, v in r.angles.items()}
    metrics = [angles.get(m, 0.0) / ANGLE_SCALE for m in SHAPE_METRICS]
    profile = [x / PROFILE_SCALE for x, _ in summary.back_profile] if summary.back_profile else [0.0] * 7
    rotation = (summary.trunk_rotation_deg or 0.0) / ROTATION_SCALE
    vec = np.array([b / BONE_SCALE for b in bones] + metrics + profile + [rotation], dtype=np.float32)
    assert vec.shape == (SHAPE_DIM,)
    return vec


class VectorIndex:
    """IndexIDMap2 over a flat (exact) index; metric "l2" (smaller = closer) or "cosine" (larger = closer)."""

    def __init__(self, path, dim: int, metric: str):
        if metric not in ("l2", "cosine"):
            raise ValueError("metric must be l2 or cosine")
        self.path, self.dim, self.metric = Path(path), dim, metric
        self.lock = threading.RLock()
        self.index = self._load() or self._empty()

    def _empty(self):
        flat = faiss.IndexFlatL2(self.dim) if self.metric == "l2" else faiss.IndexFlatIP(self.dim)
        return faiss.IndexIDMap2(flat)

    def _load(self):
        if not self.path.exists():
            return None
        try:
            index = faiss.read_index(str(self.path))
        except RuntimeError:
            return None
        return index if index.d == self.dim else None

    def _prep(self, vecs) -> np.ndarray:
        x = np.ascontiguousarray(np.asarray(vecs, dtype=np.float32).reshape(-1, self.dim))
        if self.metric == "cosine":
            faiss.normalize_L2(x)
        return x

    def _save(self):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_suffix(".tmp")
        faiss.write_index(self.index, str(tmp))
        tmp.replace(self.path)

    @property
    def ntotal(self) -> int:
        return self.index.ntotal

    def add(self, ids, vecs):
        ids = np.asarray(list(ids), dtype=np.int64)
        with self.lock:
            self.index.remove_ids(ids)  # re-adding an id replaces it
            self.index.add_with_ids(self._prep(vecs), ids)
            self._save()

    def remove(self, ids):
        ids = list(ids)
        if not ids:
            return
        with self.lock:
            self.index.remove_ids(np.asarray(ids, dtype=np.int64))
            self._save()

    def rebuild(self, items):
        """Replace the whole index with (id, vector) pairs, e.g. from Store.vectors()."""
        with self.lock:
            self.index = self._empty()
            items = list(items)
            if items:
                self.index.add_with_ids(self._prep([v for _, v in items]), np.asarray([i for i, _ in items], np.int64))
            self._save()

    def search(self, vec, k: int, allowed: set[int] | None = None, exclude: set[int] | None = None):
        """[(id, score)] best first. Filters are applied over an exact search of the whole index, which is
        cheap at this size (thousands of sessions) and keeps the results exact."""
        with self.lock:
            n = self.index.ntotal
            if not n or k <= 0:
                return []
            scores, ids = self.index.search(self._prep(vec), n if (allowed is not None or exclude) else min(k, n))
        out = []
        for score, i in zip(scores[0].tolist(), ids[0].tolist()):
            if i < 0 or (allowed is not None and i not in allowed) or (exclude and i in exclude):
                continue
            out.append((i, round(float(score), 4)))
            if len(out) == k:
                break
        return out
