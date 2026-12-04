import json
from pathlib import Path

from spine_service.contract import SpinalStatus

out = Path(__file__).resolve().parents[1] / "contract/spinal_status.schema.json"
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(json.dumps(SpinalStatus.model_json_schema(), indent=2) + "\n", encoding="utf-8")
print("wrote", out)
