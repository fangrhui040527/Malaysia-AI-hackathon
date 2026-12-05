import re
from pathlib import Path

from fastapi.testclient import TestClient

from spine_service.app import FrameIn, create_app
from spine_service.contract import SCAN_STEPS
from spine_service.pipeline import Pipeline
from spine_service.status import DEFAULT_THRESHOLDS, load_thresholds

SCAN = Path(__file__).resolve().parents[1] / "spine_service/static/scan"


def client():
    return TestClient(create_app(Pipeline(lambda _: None, load_thresholds(DEFAULT_THRESHOLDS))))


def test_scan_page_and_assets_served():
    with client() as c:
        r = c.get("/scan", follow_redirects=False)
        assert r.status_code in (302, 307) and r.headers["location"] == "/scan/"
        page = c.get("/scan/")
        assert page.status_code == 200 and "Posture scan" in page.text
        assert 'id="chooseUpload"' in page.text and 'id="scanUploadFile"' in page.text
        assert 'id="scanUploadMissing"' in page.text
        for asset in ("app.js", "protocol.js", "figures.js", "styles.css", "spine3d.js", "spinemap.js", "spine.html", "upload-session.js", "upload-video.js"):
            assert c.get(f"/scan/{asset}").status_code == 200, asset


def test_body_contract_served():
    with client() as c:
        r = c.get("/body", follow_redirects=False)
        assert r.status_code in (302, 307) and r.headers["location"] == "/body/"
        js = c.get("/body/contract.js")
        assert js.status_code == 200 and "export const BONE_IDS" in js.text
        page = c.get("/body/")
        assert 'id="startUpload"' in page.text and 'id="uploadFile"' in page.text
        for asset in ("upload.js", "upload-session.js", "upload-media.js"):
            assert c.get(f"/body/{asset}").status_code == 200


def test_protocol_step_ids_match_frame_contract():
    allowed = set(FrameIn.model_fields["step"].annotation.__args__)
    ids = re.findall(r'id: "([a-z_]+)", short:', (SCAN / "protocol.js").read_text(encoding="utf-8"))
    assert ids == list(SCAN_STEPS)
    assert set(ids) <= allowed
