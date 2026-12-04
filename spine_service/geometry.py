"""Finite 2D geometry in image coordinates (x right, y down); degrees throughout."""
import math

import numpy as np

Point = tuple[float, float]


def _points(chain, minimum=2):
    pts = np.asarray(chain, dtype=float)
    if pts.ndim != 2 or pts.shape[1] != 2 or len(pts) < minimum or not np.isfinite(pts).all():
        raise ValueError(f"need at least {minimum} finite 2D points")
    return pts


def _delta(a, b):
    pts = _points([a, b])
    delta = pts[1] - pts[0]
    if np.linalg.norm(delta) < 1e-8:
        raise ValueError("coincident landmarks")
    return delta


def angle_from_vertical(top: Point, bottom: Point) -> float:
    dx, dy = _delta(top, bottom)
    return math.degrees(math.atan2(-dx, dy))


def angle_from_horizontal(a: Point, b: Point) -> float:
    dx, dy = _delta(a, b)
    return math.degrees(math.atan2(abs(dy), abs(dx)))


def signed_level_deg(a: Point, b: Point) -> float:
    left, right = (a, b) if a[0] <= b[0] else (b, a)
    dx, dy = _delta(left, right)
    return math.degrees(math.atan2(-dy, dx))


def bend_deg(chain: list[Point]) -> float:
    pts = _points(chain, minimum=3)
    v1, v2 = _delta(pts[0], pts[1]), _delta(pts[-2], pts[-1])
    cos = float(np.clip(np.dot(v1, v2) / (np.linalg.norm(v1) * np.linalg.norm(v2)), -1, 1))
    return math.degrees(math.acos(cos))


def resample_chain(chain: list[Point], n: int) -> list[Point]:
    pts = _points(chain)
    if not isinstance(n, int) or n < 2:
        raise ValueError("need at least two output points")
    lengths = np.linalg.norm(np.diff(pts, axis=0), axis=1)
    pts = pts[np.r_[True, lengths > 1e-8]]
    if len(pts) < 2:
        raise ValueError("degenerate chain")
    cum = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
    t = np.linspace(0, cum[-1], n)
    return list(zip(np.interp(t, cum, pts[:, 0]).tolist(), np.interp(t, cum, pts[:, 1]).tolist()))
