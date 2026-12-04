# Notes for coding agents (Codex and others)

CueLab is a hackathon project (deadline 6 Dec 2026, 12:00 MYT): a webcam posture and sports-movement checker. FastAPI service plus vanilla ES-module front ends.

## Your task
- Codex task A (full-body 3D bones): `docs/codex/task-a-fullbody-bones.md`
- Codex task B (live session engine): `docs/codex/task-b-live-session.md`
- Overall plan, file ownership, datasets: `docs/plans/2026-12-05-fullbody-mvp.md`
- Shared contract, read-only for you: `spine_service/static/body/contract.js`

Edit only the files your task owns (plan §3). Ask the user before downloading data. Write any contract changes you need into your task's handoff note.

## Setup and commands (Windows; Python env in `.venv`, managed with uv)
- Run the server: `.venv/Scripts/python.exe -m spine_service.app --port 5173`
  - `/scan/` is the existing spine scan. `/body/` is the new full-body MVP.
- Python tests: `.venv/Scripts/python.exe -m pytest -q`
- JS tests: `node --test tests/js/*.test.mjs`
- Add a dev dependency: `uv add --dev <pkg>`

## Rules
- No bundler or framework. three.js 0.170 comes in through the page's import map.
- Video never leaves the browser and is never stored. Only derived angles and flags go to the server.
- Never commit secrets (`.hi3d/`, API keys), downloaded datasets (`.cache/`), or the user's own clips (`spine_service/static/scan/local/`).
- `SpinalStatus` v1.0 (`spine_service/contract.py`): add fields only, never rename.
- Commit on your task branch, in small commits, ending each message with `Co-Authored-By: OpenAI Codex <noreply@openai.com>`.
