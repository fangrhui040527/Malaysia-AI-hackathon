"""Named screening conditions from summary measurements."""
import json

import pytest

from spine_service.conditions import DEFAULT_RULES, assess, load_rules
from spine_service.contract import CONDITION_IDS, Region, SideBend
from spine_service.scoliosis import back_profile
from tests.test_scoliosis import spine_from_tilts

TH = {
    "neck.forward_deg": {"normal": [0, 15], "watch": [15, 25]},
    "upper_back.kyphosis_deg": {"normal": [0, 25], "watch": [25, 40]},
    "lower_back.lordosis_deg": {"normal": [0, 25], "watch": [25, 40]},
    "pelvis.tilt_deg": {"normal": [0, 15], "watch": [15, 25]},
    "pelvis.obliquity_deg": {"normal": [0, 2], "watch": [2, 4]},
    "shoulders.height_diff_deg": {"normal": [0, 2], "watch": [2, 4]},
}
RULES = {"scoliosis": {"possible_deg": 10, "likely_deg": 20, "trunk_rotation_possible_deg": 7},
         "flat_back": {"below_deg": 5}, "side_bend": {"possible_deg": 5, "likely_deg": 10}, "noise_pct": 1.5}


def regions(**angles):
    out = []
    for rid in ("neck", "upper_back", "lower_back", "pelvis", "shoulders"):
        a = angles.get(rid, {})
        out.append(Region(id=rid, angles=a, status="normal" if a else "unknown", confidence=0.8 if a else 0.0))
    return out


def by_id(conds):
    return {c.id: c for c in conds}


def profile(tilts):
    return back_profile(spine_from_tilts(tilts))


def test_every_condition_is_reported_once_in_a_fixed_order():
    assert [c.id for c in assess(regions(), None, None, TH, RULES)] == list(CONDITION_IDS)


def test_nothing_measured_is_unknown_not_low():
    assert all(c.level == "unknown" and c.angle_deg is None for c in assess(regions(), None, None, TH, RULES))


@pytest.mark.parametrize("tilts,level", [
    ([0] * 6, "low"),
    ([5, 3, 1, -1, -3, -5], "possible"),      # 10 deg: the boundary counts as possible
    ([10, 6, 2, -2, -6, -10], "possible"),    # 20 deg: still possible
    ([12, 7, 2, -2, -7, -12], "likely"),      # 24 deg
])
def test_scoliosis_level_from_estimated_curve(tilts, level):
    s = by_id(assess(regions(), profile(tilts), None, TH, RULES))["scoliosis"]
    assert s.level == level


def test_scoliosis_reports_pattern_curves_and_plain_evidence():
    s = by_id(assess(regions(), profile([12, 4, -12, -12, 4, 12]), None, TH, RULES))["scoliosis"]
    assert s.pattern == "s_curve" and len(s.curves) == 2 and s.angle_deg == pytest.approx(24.0, abs=0.01)
    assert any("right" in e and "upper back" in e for e in s.evidence)
    assert any("left" in e and "lower back" in e for e in s.evidence)


def test_rib_hump_raises_a_straight_reading_to_possible():
    s = by_id(assess(regions(), profile([0] * 6), -8.0, TH, RULES))["scoliosis"]
    assert s.level == "possible" and any("left side higher" in e for e in s.evidence)


def test_rib_hump_alone_still_gives_a_level():
    assert by_id(assess(regions(), None, 3.0, TH, RULES))["scoliosis"].level == "low"
    assert by_id(assess(regions(), None, 7.0, TH, RULES))["scoliosis"].level == "possible"


def test_uneven_shoulders_and_hips_are_listed_as_supporting_evidence():
    r = regions(shoulders={"height_diff_deg": 3.0}, pelvis={"obliquity_deg": 1.0})
    s = by_id(assess(r, profile([0] * 6), None, TH, RULES))["scoliosis"]
    assert any("shoulder" in e for e in s.evidence) and not any("hip" in e for e in s.evidence)


@pytest.mark.parametrize("cid,region,metric,value,level", [
    ("kyphosis", "upper_back", "kyphosis_deg", 20, "low"),
    ("kyphosis", "upper_back", "kyphosis_deg", 30, "possible"),
    ("kyphosis", "upper_back", "kyphosis_deg", 45, "likely"),
    ("hyperlordosis", "lower_back", "lordosis_deg", 30, "possible"),
    ("forward_head", "neck", "forward_deg", 26, "likely"),
    ("pelvic_tilt", "pelvis", "tilt_deg", 16, "possible"),
    ("flat_back", "lower_back", "lordosis_deg", 3, "possible"),
    ("flat_back", "lower_back", "lordosis_deg", 12, "low"),
])
def test_side_view_conditions_use_the_existing_bands(cid, region, metric, value, level):
    c = by_id(assess(regions(**{region: {metric: value}}), None, None, TH, RULES))[cid]
    assert c.level == level and c.angle_deg == value


@pytest.mark.parametrize("left,right,level", [(25, 21, "low"), (25, 20, "possible"), (28, 18, "possible"),
                                               (28, 16, "likely"), (16, 28, "likely")])
def test_uneven_side_bend_level_from_the_difference(left, right, level):
    bend = SideBend(left_deg=left, right_deg=right, difference_deg=abs(left - right))
    c = by_id(assess(regions(), None, None, TH, RULES, bend))["uneven_side_bend"]
    assert c.level == level and c.angle_deg == abs(left - right)
    assert c.evidence == [f"Bends {left}° to the left and {right}° to the right."]


def test_uneven_side_bend_needs_both_sides():
    one = SideBend(left_deg=25, right_deg=None, difference_deg=None)
    assert by_id(assess(regions(), None, None, TH, RULES, one))["uneven_side_bend"].level == "unknown"
    assert by_id(assess(regions(), None, None, TH, RULES, None))["uneven_side_bend"].level == "unknown"


def test_uneven_bending_adds_a_hint_to_scoliosis_without_raising_its_level():
    uneven = SideBend(left_deg=28, right_deg=16, difference_deg=12)
    even = SideBend(left_deg=25, right_deg=23, difference_deg=2)
    straight = profile([0] * 6)
    sco = by_id(assess(regions(), straight, None, TH, RULES, uneven))["scoliosis"]
    assert sco.level == "low" and "Bends unevenly to the sides (12° difference)." in sco.evidence
    calm = by_id(assess(regions(), straight, None, TH, RULES, even))["scoliosis"]
    assert not any("unevenly" in e for e in calm.evidence)


def test_missing_threshold_rule_gives_unknown_instead_of_crashing():
    c = by_id(assess(regions(neck={"forward_deg": 30}), None, None, {}, RULES))["forward_head"]
    assert c.level == "unknown"


def test_default_rules_file_loads():
    rules = load_rules(DEFAULT_RULES)
    assert rules["scoliosis"]["possible_deg"] < rules["scoliosis"]["likely_deg"]


@pytest.mark.parametrize("change", [
    {"scoliosis": {"possible_deg": 30, "likely_deg": 20, "trunk_rotation_possible_deg": 7}},
    {"flat_back": {"below_deg": -1}},
    {"side_bend": {"possible_deg": 12, "likely_deg": 10}},
    {"noise_pct": "x"},
])
def test_invalid_rules_rejected(tmp_path, change):
    path = tmp_path / "rules.json"
    path.write_text(json.dumps({**RULES, **change}), encoding="utf-8")
    with pytest.raises(ValueError):
        load_rules(path)
