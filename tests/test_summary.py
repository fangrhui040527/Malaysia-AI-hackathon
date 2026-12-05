import pytest
from fastapi.testclient import TestClient

from spine_service.app import create_app
from spine_service.contract import REGION_IDS, ModelInfo, Quality, Region, SpinalStatus
from spine_service.pipeline import Pipeline
from spine_service.summary import summarize

# Fixed rules so this test survives Task 12 recalibration.
TH = {
    "neck.forward_deg": {"normal": [0, 15], "watch": [15, 25]},
    "shoulders.height_diff_deg": {"normal": [0, 2], "watch": [2, 4]},
}


def frame(step, angles_by_region, ok=True, bones=None, ts=1):
    regions = [
        Region(id=r, angles=angles_by_region.get(r, {}), status="normal" if r in angles_by_region else "unknown",
               confidence=0.8 if r in angles_by_region else 0.0)
        for r in REGION_IDS
    ]
    return SpinalStatus(session_id="s", step=step, timestamp_ms=ts,
                        quality=Quality(ok=ok, confidence=0.8 if ok else 0.1, issues=[] if ok else ["x"]),
                        model=ModelInfo(name="m", version="v"), regions=regions, bones=bones or {})


def test_median_and_reclassify():
    frames = [
        frame("side_stance", {"neck": {"forward_deg": 10.0}}, bones={"L5": (2.0, 0, 0)}),
        frame("side_stance", {"neck": {"forward_deg": 30.0}}, bones={"L5": (4.0, 0, 0)}),
        frame("front_stance", {"shoulders": {"height_diff_deg": 3.0}}, bones={"L5": (0, 0, 6.0)}),
        frame("side_stance", {"neck": {"forward_deg": 99.0}}, ok=False),
    ]
    s = summarize(frames, TH)
    r = {x.id: x for x in s.regions}
    assert s.step == "summary"
    assert r["neck"].angles["forward_deg"] == pytest.approx(20.0)
    assert r["neck"].status == "watch"
    assert r["shoulders"].status == "watch"
    assert r["pelvis"].status == "unknown"
    assert s.bones["L5"] == pytest.approx((3.0, 0.0, 6.0))


def test_summary_screens_for_scoliosis_from_back_view_frames():
    from tests.test_scoliosis import spine_from_tilts
    from spine_service.scoliosis import back_profile
    curved = back_profile(spine_from_tilts([12, 7, 2, -2, -7, -12]))
    straight = back_profile(spine_from_tilts([0] * 6))
    frames = [frame("back_stance", {"shoulders": {"height_diff_deg": 1.0}}, bones={"T6": (0, 0, -3.0)})
              for _ in range(3)]
    for f, p in zip(frames, [curved, curved, straight]):
        f.back_profile = p
    bend = frame("forward_bend", {"shoulders": {"height_diff_deg": 1.0}}, ok=False)
    bend.trunk_rotation_deg = 8.0
    s = summarize(frames + [bend], TH)
    sco = next(c for c in s.conditions if c.id == "scoliosis")
    assert s.back_profile == curved  # median of three frames
    assert sco.level == "likely" and sco.pattern == "c_curve" and sco.angle_deg == pytest.approx(24.0, abs=0.01)
    assert s.trunk_rotation_deg == 8.0
    assert s.bones["T6"] == pytest.approx((0.0, 0.0, -3.0))  # back view now poses the sideways bend


def bend(step, deg, ok=True):
    f = frame(step, {}, ok=ok)
    f.side_bend_deg = deg
    return f


def test_side_bend_left_right_and_difference():
    frames = [frame("side_stance", {"neck": {"forward_deg": 10.0}}),
              bend("side_bend_left", -28.0), bend("side_bend_left", -26.0),
              bend("side_bend_left", 3.0),           # leaned the wrong way: ignored
              bend("side_bend_left", -60.0, ok=False),  # unusable frame: ignored
              bend("side_bend_right", 16.0), bend("side_bend_right", 18.0)]
    s = summarize(frames, TH)
    assert (s.side_bend.left_deg, s.side_bend.right_deg, s.side_bend.difference_deg) == (27.0, 17.0, 10.0)
    uneven = next(c for c in s.conditions if c.id == "uneven_side_bend")
    assert uneven.level == "possible" and uneven.angle_deg == 10.0


def test_one_sided_bend_has_no_difference():
    s = summarize([frame("side_stance", {"neck": {"forward_deg": 10.0}}), bend("side_bend_left", -20.0)], TH)
    assert s.side_bend.left_deg == 20.0 and s.side_bend.right_deg is None and s.side_bend.difference_deg is None
    assert next(c for c in s.conditions if c.id == "uneven_side_bend").level == "unknown"


def test_full_scan_with_side_bends_is_complete():
    TH_ALL = {**TH, "pelvis.obliquity_deg": {"normal": [0, 2], "watch": [2, 4]}}
    frames = [frame("front_stance", {"shoulders": {"height_diff_deg": 1.0}}),
              frame("side_stance", {"neck": {"forward_deg": 10.0}}),
              frame("back_stance", {"shoulders": {"height_diff_deg": 1.0}}),
              bend("side_bend_left", -25.0), bend("side_bend_right", 24.0),
              frame("shoulder_abduction", {"shoulders": {"height_diff_deg": 1.0}}),
              frame("walking", {"pelvis": {"obliquity_deg": 1.0}})]
    s = summarize(frames, TH_ALL)
    assert s.quality.issues == []  # no forward bend needed any more
    assert "incomplete_scan" in summarize(frames[:3] + frames[5:], TH_ALL).quality.issues


def test_frames_without_profiles_still_summarize_with_unknown_scoliosis():
    s = summarize([frame("side_stance", {"neck": {"forward_deg": 10.0}})], TH)
    conds = {c.id: c for c in s.conditions}
    assert conds["scoliosis"].level == "unknown" and conds["forward_head"].level == "low"
    assert conds["uneven_side_bend"].level == "unknown"
    assert s.back_profile is None and s.trunk_rotation_deg is None and s.side_bend is None


def test_no_usable_frames():
    with pytest.raises(ValueError):
        summarize([frame("side_stance", {}, ok=False)], TH)


def test_summary_endpoint():
    app = create_app(Pipeline(lambda img: None, TH))
    c = TestClient(app)
    body = [frame("side_stance", {"neck": {"forward_deg": 5.0}}).model_dump(mode="json")]
    r = c.post("/summary", json=body)
    assert r.status_code == 200 and r.json()["step"] == "summary"
    bad = [frame("side_stance", {}, ok=False).model_dump(mode="json")]
    assert c.post("/summary", json=bad).status_code == 422


@pytest.mark.parametrize("change", ["session", "model", "summary"])
def test_incompatible_scan_frames_rejected(change):
    a = frame("side_stance", {"neck": {"forward_deg": 5}})
    b = a.model_copy(deep=True)
    if change == "session": b.session_id = "someone-else"
    if change == "model": b.model.version = "different"
    if change == "summary": b.step = "summary"
    with pytest.raises(ValueError): summarize([a, b], TH)


def test_unknown_measurements_do_not_pollute_median():
    a = frame("side_stance", {"neck": {"forward_deg": 10}})
    b = frame("side_stance", {"neck": {"forward_deg": 99}})
    b.regions[0].status = "unknown"
    assert summarize([a, b], TH).regions[0].angles["forward_deg"] == 10


def test_summary_timestamp_is_latest_valid_frame_not_list_order():
    a = frame("side_stance", {"neck": {"forward_deg": 10}}, ts=100)
    b = frame("side_stance", {"neck": {"forward_deg": 20}}, ts=1)
    assert summarize([a, b], TH).timestamp_ms == 100


def test_quality_ok_without_any_measurement_is_not_success():
    with pytest.raises(ValueError): summarize([frame("side_stance", {})], TH)


def test_unexpected_metrics_return_validation_error_not_server_error():
    c = TestClient(create_app(Pipeline(lambda _: None, TH)))
    body = [frame("side_stance", {"neck": {"invented_metric": 5}}).model_dump(mode="json")]
    assert c.post("/summary", json=body).status_code == 422


def test_partial_scan_marked_in_quality_issues():
    result = summarize([frame("side_stance", {"neck": {"forward_deg": 5}})], TH)
    assert "incomplete_scan" in result.quality.issues


@pytest.mark.parametrize("step,value", [("walking", 5), ("front_stance", 5),
                                          ("side_stance", -1), ("side_stance", 181)])
def test_wrong_view_or_out_of_range_measurement_rejected(step, value):
    valid = frame("side_stance", {"neck": {"forward_deg": 10}})
    invalid = frame(step, {"neck": {"forward_deg": value}})
    with pytest.raises(ValueError):
        summarize([valid, invalid], TH)
