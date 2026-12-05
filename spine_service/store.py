"""SQLite store for profiles, scan/body sessions, bones, statuses, conditions, reports and vector copies.

SQLite is the source of truth; the FAISS indexes (vectors.py) are rebuildable from the `vectors` table.
Health data stays in one local file (git-ignored). Deleting a profile deletes everything it owns."""
import json
import sqlite3
import threading
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

from spine_service.contract import SpinalStatus

SCHEMA_VERSION = 2  # 2: personal_models (CREATE IF NOT EXISTS upgrades version 1 files in place)
SCHEMA = """
CREATE TABLE IF NOT EXISTS profiles (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  birth_year INTEGER, sex TEXT, height_cm REAL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (
  id INTEGER PRIMARY KEY, profile_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('spine', 'body')), created_at TEXT NOT NULL, mode TEXT,
  scan_id TEXT, model_name TEXT, model_version TEXT, quality_ok INTEGER, quality_confidence REAL,
  issues TEXT NOT NULL DEFAULT '[]');
CREATE INDEX IF NOT EXISTS sessions_by_profile ON sessions (profile_id, created_at);
CREATE TABLE IF NOT EXISTS spine_results (
  session_id INTEGER PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE,
  summary TEXT NOT NULL, back_profile TEXT, trunk_rotation_deg REAL);
CREATE TABLE IF NOT EXISTS bones (
  session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE, bone TEXT NOT NULL,
  x REAL NOT NULL, y REAL NOT NULL, z REAL NOT NULL, PRIMARY KEY (session_id, bone));
CREATE TABLE IF NOT EXISTS region_status (
  session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE, region TEXT NOT NULL,
  status TEXT NOT NULL, confidence REAL NOT NULL, angles TEXT NOT NULL, PRIMARY KEY (session_id, region));
CREATE TABLE IF NOT EXISTS conditions (
  session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE, condition TEXT NOT NULL,
  level TEXT NOT NULL, angle_deg REAL, pattern TEXT, curves TEXT NOT NULL, evidence TEXT NOT NULL,
  PRIMARY KEY (session_id, condition));
CREATE TABLE IF NOT EXISTS body_results (
  session_id INTEGER PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE,
  flags TEXT NOT NULL, answers TEXT NOT NULL, stats TEXT NOT NULL, coach TEXT);
CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY, session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  kind TEXT NOT NULL, text TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS reports_by_session ON reports (session_id);
-- owner_id is a session id (spine_shape) or a report id (report_text); removed explicitly on delete.
CREATE TABLE IF NOT EXISTS vectors (
  space TEXT NOT NULL, owner_id INTEGER NOT NULL, vec BLOB NOT NULL, PRIMARY KEY (space, owner_id));
-- A spine scan's own Hi3D model (personal.py); the GLB itself is data/personal/<session_id>.glb.
CREATE TABLE IF NOT EXISTS personal_models (
  session_id INTEGER PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('quoted', 'running', 'ready', 'failed')),
  quote_id TEXT, points REAL, task_id TEXT, progress INTEGER, model_page_url TEXT, error TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
"""


def now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _json(value) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


class Store:
    def __init__(self, path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(self.path, check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        self.lock = threading.RLock()
        with self.lock, self.db:
            self.db.execute("PRAGMA foreign_keys = ON")
            self.db.execute("PRAGMA journal_mode = WAL")
            self.db.executescript(SCHEMA)
            self.db.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")

    def close(self):
        with self.lock:
            self.db.close()

    def _rows(self, sql, args=()):
        with self.lock:
            return [dict(r) for r in self.db.execute(sql, args).fetchall()]

    # ---------- profiles ----------
    def create_profile(self, name: str, birth_year: int | None = None, sex: str | None = None,
                       height_cm: float | None = None) -> dict:
        try:
            with self.lock, self.db:
                cur = self.db.execute(
                    "INSERT INTO profiles (name, birth_year, sex, height_cm, created_at) VALUES (?, ?, ?, ?, ?)",
                    (name.strip(), birth_year, sex, height_cm, now_iso()))
        except sqlite3.IntegrityError as exc:
            raise ValueError("a profile with this name already exists") from exc
        return self.get_profile(cur.lastrowid)

    def get_profile(self, profile_id: int) -> dict | None:
        rows = self._rows("SELECT * FROM profiles WHERE id = ?", (profile_id,))
        return rows[0] if rows else None

    def list_profiles(self) -> list[dict]:
        return self._rows("SELECT * FROM profiles ORDER BY name COLLATE NOCASE")

    def delete_profile(self, profile_id: int) -> dict:
        """Deletes the profile and everything it owns. Returns the ids to drop from the FAISS indexes."""
        with self.lock, self.db:
            sessions = [r[0] for r in self.db.execute(
                "SELECT id FROM sessions WHERE profile_id = ? ORDER BY id", (profile_id,))]
            reports = [r[0] for r in self.db.execute(
                "SELECT r.id FROM reports r JOIN sessions s ON s.id = r.session_id WHERE s.profile_id = ? ORDER BY r.id",
                (profile_id,))]
            self.db.executemany("DELETE FROM vectors WHERE space = 'spine_shape' AND owner_id = ?", [(i,) for i in sessions])
            self.db.executemany("DELETE FROM vectors WHERE space = 'report_text' AND owner_id = ?", [(i,) for i in reports])
            self.db.execute("DELETE FROM profiles WHERE id = ?", (profile_id,))
        return {"sessions": sessions, "reports": reports}

    # ---------- sessions ----------
    def _new_session(self, profile_id, kind, created_at, **cols) -> int:
        if self.get_profile(profile_id) is None:
            raise KeyError(f"no profile {profile_id}")
        names = ["profile_id", "kind", "created_at", *cols]
        cur = self.db.execute(f"INSERT INTO sessions ({', '.join(names)}) VALUES ({', '.join('?' * len(names))})",
                              (profile_id, kind, created_at or now_iso(), *cols.values()))
        return cur.lastrowid

    def save_spine(self, profile_id: int, summary: SpinalStatus, created_at: str | None = None) -> int:
        with self.lock, self.db:
            sid = self._new_session(
                profile_id, "spine", created_at, scan_id=summary.session_id, model_name=summary.model.name,
                model_version=summary.model.version, quality_ok=int(summary.quality.ok),
                quality_confidence=summary.quality.confidence, issues=_json(summary.quality.issues))
            self.db.execute("INSERT INTO spine_results VALUES (?, ?, ?, ?)", (
                sid, summary.model_dump_json(),
                _json(summary.back_profile) if summary.back_profile else None, summary.trunk_rotation_deg))
            self.db.executemany("INSERT INTO bones VALUES (?, ?, ?, ?, ?)",
                                [(sid, b, *xyz) for b, xyz in summary.bones.items()])
            self.db.executemany("INSERT INTO region_status VALUES (?, ?, ?, ?, ?)",
                                [(sid, r.id, r.status, r.confidence, _json(r.angles)) for r in summary.regions])
            self.db.executemany("INSERT INTO conditions VALUES (?, ?, ?, ?, ?, ?, ?)", [
                (sid, c.id, c.level, c.angle_deg, c.pattern, _json([k.model_dump(mode="json") for k in c.curves]),
                 _json(c.evidence)) for c in summary.conditions])
        return sid

    def save_body(self, profile_id: int, mode: str, flags: list, answers: dict, stats: dict,
                  coach: dict | None = None, created_at: str | None = None) -> int:
        with self.lock, self.db:
            sid = self._new_session(profile_id, "body", created_at, mode=mode)
            self.db.execute("INSERT INTO body_results VALUES (?, ?, ?, ?, ?)",
                            (sid, _json(flags), _json(answers), _json(stats), _json(coach) if coach else None))
        return sid

    def list_sessions(self, profile_id: int) -> list[dict]:
        rows = self._rows("SELECT id, profile_id, kind, created_at, mode, quality_ok FROM sessions "
                          "WHERE profile_id = ? ORDER BY created_at DESC, id DESC", (profile_id,))
        for r in rows:
            r["levels"] = {c["condition"]: c["level"] for c in self._rows(
                "SELECT condition, level FROM conditions WHERE session_id = ?", (r["id"],))}
            r["flags"] = len(self._body_json(r["id"]).get("flags", []))
        return rows

    def _body_json(self, sid) -> dict:
        rows = self._rows("SELECT flags, answers, stats, coach FROM body_results WHERE session_id = ?", (sid,))
        return {k: json.loads(v) if v else None for k, v in rows[0].items()} if rows else {}

    def get_session(self, session_id: int) -> dict:
        rows = self._rows("SELECT * FROM sessions WHERE id = ?", (session_id,))
        if not rows:
            raise KeyError(f"no session {session_id}")
        s = rows[0]
        s["quality_ok"] = bool(s["quality_ok"]) if s["quality_ok"] is not None else None
        s["issues"] = json.loads(s["issues"])
        s["reports"] = self._rows("SELECT id, kind, text, created_at FROM reports WHERE session_id = ? ORDER BY id",
                                  (session_id,))
        if s["kind"] == "body":
            return s | self._body_json(session_id)
        spine = self._rows("SELECT summary FROM spine_results WHERE session_id = ?", (session_id,))
        s["summary"] = json.loads(spine[0]["summary"]) if spine else None
        s["bones"] = {r["bone"]: [r["x"], r["y"], r["z"]] for r in self._rows(
            "SELECT bone, x, y, z FROM bones WHERE session_id = ?", (session_id,))}
        s["regions"] = {r["region"]: {"status": r["status"], "confidence": r["confidence"],
                                      "angles": json.loads(r["angles"])}
                        for r in self._rows("SELECT * FROM region_status WHERE session_id = ?", (session_id,))}
        s["conditions"] = {r["condition"]: {"level": r["level"], "angle_deg": r["angle_deg"], "pattern": r["pattern"],
                                            "curves": json.loads(r["curves"]), "evidence": json.loads(r["evidence"])}
                           for r in self._rows("SELECT * FROM conditions WHERE session_id = ?", (session_id,))}
        return s

    def session_owners(self, session_ids) -> dict[int, int]:
        ids = list(session_ids)
        if not ids:
            return {}
        rows = self._rows(f"SELECT id, profile_id FROM sessions WHERE id IN ({', '.join('?' * len(ids))})", ids)
        return {r["id"]: r["profile_id"] for r in rows}

    # ---------- reports ----------
    def add_report(self, session_id: int, kind: str, text: str) -> int:
        with self.lock, self.db:
            cur = self.db.execute("INSERT INTO reports (session_id, kind, text, created_at) VALUES (?, ?, ?, ?)",
                                  (session_id, kind, text, now_iso()))
        return cur.lastrowid

    def reports_by_ids(self, ids) -> dict[int, dict]:
        ids = list(ids)
        if not ids:
            return {}
        rows = self._rows(
            "SELECT r.id, r.session_id, r.kind, r.text, r.created_at, s.profile_id, s.kind AS session_kind "
            f"FROM reports r JOIN sessions s ON s.id = r.session_id WHERE r.id IN ({', '.join('?' * len(ids))})", ids)
        return {r["id"]: r for r in rows}

    def report_ids_for_profile(self, profile_id: int) -> set[int]:
        return {r["id"] for r in self._rows(
            "SELECT r.id FROM reports r JOIN sessions s ON s.id = r.session_id WHERE s.profile_id = ?", (profile_id,))}

    def recent_reports(self, profile_id: int, limit: int) -> list[dict]:
        return self._rows(
            "SELECT r.id, r.session_id, r.kind, r.text, r.created_at FROM reports r JOIN sessions s ON s.id = r.session_id "
            "WHERE s.profile_id = ? ORDER BY r.created_at DESC, r.id DESC LIMIT ?", (profile_id, limit))

    def reports_without_vectors(self) -> list[dict]:
        return self._rows("SELECT id, text FROM reports WHERE id NOT IN "
                          "(SELECT owner_id FROM vectors WHERE space = 'report_text') ORDER BY id")

    # ---------- personal Hi3D models ----------
    PERSONAL_FIELDS = ("status", "quote_id", "points", "task_id", "progress", "model_page_url", "error")

    def get_personal(self, session_id: int) -> dict | None:
        rows = self._rows("SELECT * FROM personal_models WHERE session_id = ?", (session_id,))
        return rows[0] if rows else None

    def put_personal(self, session_id: int, **fields):
        """Insert or update; fields not given keep their stored value."""
        unknown = set(fields) - set(self.PERSONAL_FIELDS)
        if unknown:
            raise ValueError(f"unknown fields: {sorted(unknown)}")
        now = now_iso()
        with self.lock, self.db:
            if self.get_personal(session_id) is None:
                cols = ["session_id", *fields, "created_at", "updated_at"]
                self.db.execute(f"INSERT INTO personal_models ({', '.join(cols)}) VALUES ({', '.join('?' * len(cols))})",
                                (session_id, *fields.values(), now, now))
            else:
                sets = ", ".join(f"{k} = ?" for k in [*fields, "updated_at"])
                self.db.execute(f"UPDATE personal_models SET {sets} WHERE session_id = ?",
                                (*fields.values(), now, session_id))

    def personal_with_status(self, status: str) -> list[int]:
        return [r["session_id"] for r in self._rows(
            "SELECT session_id FROM personal_models WHERE status = ? ORDER BY session_id", (status,))]

    # ---------- vectors ----------
    def put_vector(self, space: str, owner_id: int, vec: np.ndarray):
        with self.lock, self.db:
            self.db.execute("INSERT OR REPLACE INTO vectors VALUES (?, ?, ?)",
                            (space, owner_id, np.asarray(vec, dtype=np.float32).tobytes()))

    def vectors(self, space: str):
        with self.lock:
            rows = self.db.execute("SELECT owner_id, vec FROM vectors WHERE space = ? ORDER BY owner_id", (space,)).fetchall()
        return [(r[0], np.frombuffer(r[1], dtype=np.float32)) for r in rows]

    def count_vectors(self, space: str) -> int:
        with self.lock:
            return self.db.execute("SELECT COUNT(*) FROM vectors WHERE space = ?", (space,)).fetchone()[0]
