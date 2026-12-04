import pytest

from spine_service.bones import SPINE_BONES, facing_sign, girdle_bones, spine_bone_rotations, skull_bone
from spine_service.keypoints import to_named
from tests.helpers import make_raw, straight_spine, upright_body


def test_bone_names():
    assert len(SPINE_BONES) == 24
    assert SPINE_BONES[0] == "C1" and SPINE_BONES[7] == "T1" and SPINE_BONES[-1] == "L5"


def test_straight_spine_all_zero():
    rot = spine_bone_rotations([(100, 0), (100, 100), (100, 200)], "side_stance")
    assert set(rot) == set(SPINE_BONES)
    assert all(v == pytest.approx((0, 0, 0), abs=1e-6) for v in rot.values())


def test_side_bend_locals_telescope():
    rot = spine_bone_rotations([(100, 0), (100, 100), (150, 200)], "side_stance", facing=1.0)
    assert rot["L5"][0] == pytest.approx(-26.565, abs=0.01)   # bottom segment lean
    assert sum(v[0] for v in rot.values()) == pytest.approx(0, abs=0.05)  # top segment vertical (2dp rounding)
    assert all(v[1] == 0 and v[2] == 0 for v in rot.values())


def test_facing_flips_sign():
    a = spine_bone_rotations([(100, 0), (100, 100), (150, 200)], "side_stance", facing=1.0)
    b = spine_bone_rotations([(100, 0), (100, 100), (150, 200)], "side_stance", facing=-1.0)
    assert a["L5"][0] == pytest.approx(-b["L5"][0])


def test_front_uses_z_back_flips():
    f = spine_bone_rotations([(100, 0), (100, 100), (150, 200)], "front_stance")
    k = spine_bone_rotations([(100, 0), (100, 100), (150, 200)], "back_stance")
    assert f["L5"][0] == 0 and f["L5"][2] == pytest.approx(-26.565, abs=0.01)
    assert k["L5"][2] == pytest.approx(26.565, abs=0.01)


def test_girdle_front_and_side():
    body = {**upright_body(), "shoulder_r": (120.0, 90.0)}  # image-right shoulder higher
    kp = to_named(*make_raw(body, straight_spine()))
    g = girdle_bones(kp, "front_stance")
    assert g["shoulder_girdle"][2] > 0 and g["pelvis"] == pytest.approx((0, 0, 0))
    assert girdle_bones(kp, "side_stance") == {"pelvis": (0, 0, 0)}


def test_facing_sign():
    kp = to_named(*make_raw(upright_body(), straight_spine()))  # nose x 110 > ear x 100
    assert facing_sign(kp) == 1.0


@pytest.mark.parametrize("step", ["forward_bend", "shoulder_abduction", "walking"])
def test_unmeasured_spine_is_not_posed(step):
    assert spine_bone_rotations(straight_spine(), step) == {}


def test_forward_bend_only_outputs_measured_girdle():
    kp = to_named(*make_raw(upright_body(), straight_spine()))
    assert set(girdle_bones(kp, "forward_bend")) == {"shoulder_girdle"}


def test_skull_local_rotation_tracks_forward_head():
    body = {**upright_body(), "ear_l": (130., 70.), "ear_r": (130., 70.), "nose": (140., 60.)}
    kp = to_named(*make_raw(body, straight_spine()))
    assert skull_bone(kp, "side_stance")["skull"] == pytest.approx((45, 0, 0))
    assert skull_bone(kp, "front_stance") == {}
