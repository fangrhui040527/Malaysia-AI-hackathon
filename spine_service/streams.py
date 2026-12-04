"""Recorded contract stream validation and descriptive repeatability statistics."""
from collections import defaultdict
from glob import glob
from pathlib import Path
from statistics import median, pstdev

from spine_service.contract import SpinalStatus


def expand_paths(patterns):
    paths = sorted({Path(p) for pattern in patterns for p in glob(str(pattern))})
    if not paths:
        raise ValueError("no matching stream files")
    return paths


def read_stream(path):
    with Path(path).open(encoding="utf-8") as stream:
        for number, line in enumerate(stream, 1):
            try:
                yield SpinalStatus.model_validate_json(line)
            except ValueError as exc:
                raise ValueError(f"{path}:{number}: invalid SpinalStatus") from exc


def validate_stream(path, minimum_frames=100):
    total = good = 0
    for frame in read_stream(path):
        total += 1
        good += frame.quality.ok
        if not frame.quality.ok and (frame.bones or any(r.status != "unknown" or r.angles for r in frame.regions)):
            raise ValueError(f"{path}:{total}: failed-quality frame must be unknown with no measurements")
    if total < minimum_frames:
        raise ValueError(f"{path}: need at least {minimum_frames} frames, got {total}")
    return {"frames": total, "quality_ok": good}


def calibration_report(frames):
    values = defaultdict(lambda: defaultdict(list))
    for frame in frames:
        if frame.quality.ok:
            for region in frame.regions:
                if region.status != "unknown":
                    for metric, value in region.angles.items():
                        values[f"{region.id}.{metric}"][frame.session_id].append(value)
    if not values:
        raise ValueError("no usable measurements")
    report = {}
    for metric, sessions in sorted(values.items()):
        medians = {key: median(v) for key, v in sessions.items()}
        noise = median([pstdev(v) for v in sessions.values() if len(v) > 1] or [0])
        report[metric] = {"session_medians": medians, "noise_deg": round(noise, 4),
                          "noise_band_deg": max(2 * noise, 2.0),
                          "suggested_demo_normal_hi": max(medians.values()) + 2 * noise}
    return report


def compare_repeats(first, second):
    a, b = calibration_report(first), calibration_report(second)
    report = {}
    for metric in sorted(a.keys() | b.keys()):
        if metric not in a or metric not in b:
            report[metric] = {"pass": False, "reason": "missing metric in a repeat"}
            continue
        if len(a[metric]["session_medians"]) != 1 or len(b[metric]["session_medians"]) != 1:
            raise ValueError("each repeat must contain exactly one session")
        diff = abs(next(iter(a[metric]["session_medians"].values())) - next(iter(b[metric]["session_medians"].values())))
        band = max(a[metric]["noise_band_deg"], b[metric]["noise_band_deg"])
        report[metric] = {"difference_deg": round(diff, 4), "noise_band_deg": band, "pass": diff < band}
    return report
