"""Per-profile history: SQLite (source of truth) + FAISS indexes for similar spine shapes and report search.

data/cuelab.db holds every value; data/faiss/*.index are rebuilt from it whenever they are missing or out of
step. Text search and coach memory need the local embedder (scripts/setup_embedder.py); without it they fall
back to the most recent reports and search reports itself as off."""
import logging
from pathlib import Path

from spine_service.contract import SpinalStatus
from spine_service.reports import body_report, coach_answer_report, spine_report
from spine_service.store import Store, now_iso
from spine_service.vectors import SHAPE_DIM, VectorIndex, shape_vector

log = logging.getLogger(__name__)
DEFAULT_DATA_DIR = Path(__file__).resolve().parents[1] / "data"
SHAPE, TEXT = "spine_shape", "report_text"


class SearchOff(RuntimeError):
    """Report search needs the local embedder."""


class History:
    def __init__(self, store: Store, data_dir, embedder=None):
        self.store, self.embedder = store, embedder
        self.personal_dir = Path(data_dir) / "personal"
        faiss_dir = Path(data_dir) / "faiss"
        self.shape = VectorIndex(faiss_dir / f"{SHAPE}.index", SHAPE_DIM, "l2")
        self.text = VectorIndex(faiss_dir / f"{TEXT}.index", embedder.dim, "cosine") if embedder else None
        self._sync()

    @classmethod
    def open(cls, data_dir=DEFAULT_DATA_DIR, embedder=None) -> "History":
        return cls(Store(Path(data_dir) / "cuelab.db"), data_dir, embedder)

    def close(self):
        self.store.close()

    def _sync(self):
        if self.shape.ntotal != self.store.count_vectors(SHAPE):
            log.info("Rebuilding the spine-shape index from SQLite")
            self.shape.rebuild(self.store.vectors(SHAPE))
        if not self.text:
            return
        missing = self.store.reports_without_vectors()
        if missing:  # saved while the embedder was missing
            for r, v in zip(missing, self.embedder.embed([r["text"] for r in missing])):
                self.store.put_vector(TEXT, r["id"], v)
        stored = self.store.vectors(TEXT)
        if stored and len(stored[0][1]) != self.embedder.dim:
            raise RuntimeError("stored report vectors come from a different embedder; delete data/faiss and the "
                               "report_text rows to re-index")
        if missing or self.text.ntotal != len(stored):
            log.info("Rebuilding the report index from SQLite")
            self.text.rebuild(stored)

    def status(self) -> dict:
        return {"profiles": len(self.store.list_profiles()), "text_search": self.text is not None,
                "shape_vectors": self.shape.ntotal, "report_vectors": self.text.ntotal if self.text else 0}

    # ---------- profiles ----------
    def create_profile(self, fields: dict) -> dict:
        return self.store.create_profile(**fields)

    def delete_profile(self, profile_id: int) -> dict:
        gone = self.store.delete_profile(profile_id)
        self.shape.remove(gone["sessions"])
        if self.text:
            self.text.remove(gone["reports"])
        for sid in gone["sessions"]:  # each scan's own Hi3D model (personal.py)
            (self.personal_dir / f"{sid}.glb").unlink(missing_ok=True)
        return gone

    # ---------- saving ----------
    def _report(self, session_id: int, kind: str, text: str) -> int:
        rid = self.store.add_report(session_id, kind, text)
        if self.text:
            vec = self.embedder.embed([text])[0]
            self.store.put_vector(TEXT, rid, vec)
            self.text.add([rid], vec[None])
        return rid

    def save_spine(self, profile_id: int, summary: SpinalStatus, created_at: str | None = None) -> dict:
        created_at = created_at or now_iso()
        sid = self.store.save_spine(profile_id, summary, created_at)
        vec = shape_vector(summary)
        self.store.put_vector(SHAPE, sid, vec)
        self.shape.add([sid], vec[None])
        return {"session_id": sid, "report_id": self._report(sid, "spine_summary", spine_report(summary, created_at))}

    def save_body(self, profile_id: int, body: dict, created_at: str | None = None) -> dict:
        created_at = created_at or now_iso()
        sid = self.store.save_body(profile_id, body["mode"], body.get("flags") or [], body.get("answers") or {},
                                   body.get("stats") or {}, body.get("coach"), created_at)
        return {"session_id": sid, "report_id": self._report(sid, "body_summary", body_report(body, created_at))}

    def add_coach_answer(self, session_id: int, question: str, answer: str) -> int:
        self.store.get_session(session_id)  # KeyError when it does not exist
        return self._report(session_id, "coach_answer", coach_answer_report(question, answer))

    # ---------- finding ----------
    def similar(self, session_id: int, k: int = 5, scope: str = "mine") -> list[dict]:
        """Spine scans with the closest shape. scope "mine" = same profile, "all" = other profiles only."""
        me = self.store.get_session(session_id)
        if me["kind"] != "spine":
            return []
        vec = shape_vector(SpinalStatus.model_validate(me["summary"]))
        owners = self.store.session_owners(i for i, _ in self.store.vectors(SHAPE))
        allowed = {i for i, p in owners.items() if (p == me["profile_id"]) == (scope == "mine")}
        hits = self.shape.search(vec, k, allowed=allowed, exclude={session_id})
        out = []
        for sid, dist in hits:
            s = self.store.get_session(sid)
            out.append({"session_id": sid, "same_profile": s["profile_id"] == me["profile_id"],
                        "created_at": s["created_at"], "distance": dist,
                        "levels": {c: v["level"] for c, v in s["conditions"].items()}})
        return out

    def search(self, query: str, profile_id: int | None, k: int = 5) -> list[dict]:
        if not self.text:
            raise SearchOff("report search is off: run python -m scripts.setup_embedder")
        allowed = self.store.report_ids_for_profile(profile_id) if profile_id is not None else None
        hits = self.text.search(self.embedder.embed([query])[0], k, allowed=allowed)
        reports = self.store.reports_by_ids(i for i, _ in hits)
        return [{"report_id": rid, "score": score, **{k: reports[rid][k] for k in
                 ("session_id", "profile_id", "kind", "session_kind", "text", "created_at")}}
                for rid, score in hits if rid in reports]

    def context(self, profile_id: int, query: str, k: int = 3) -> list[str]:
        """Past reports for the coach: most relevant to `query`, or most recent without the embedder."""
        if self.text and query.strip():
            rows = self.search(query, profile_id, k)
        else:
            rows = self.store.recent_reports(profile_id, k)
        return [f"[{r['created_at'][:10]}] {r['text']}" for r in rows]
