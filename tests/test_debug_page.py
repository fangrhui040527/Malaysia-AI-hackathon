from fastapi.testclient import TestClient
from spine_service.app import create_app
from spine_service.pipeline import Pipeline
from spine_service.status import DEFAULT_THRESHOLDS, load_thresholds


def test_local_test_page_and_schema_are_available():
    with TestClient(create_app(Pipeline(lambda _: None, load_thresholds(DEFAULT_THRESHOLDS)))) as client:
        assert client.get("/debug").status_code == 200
        schema = client.get("/schema").json()
        assert schema["properties"]["schema_version"]["const"] == "1.0"
