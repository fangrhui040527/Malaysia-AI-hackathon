"""Bounded per-session EMA; reset on step change, disconnect or tracking loss."""
from collections import OrderedDict
import math


class AngleSmoother:
    def __init__(self, alpha: float = .4, max_sessions: int = 64):
        if not math.isfinite(alpha) or not 0 < alpha <= 1 or max_sessions < 1:
            raise ValueError("invalid smoothing settings")
        self.alpha, self.max_sessions = alpha, max_sessions
        self._sessions = OrderedDict()

    def reset(self, session_id: str):
        self._sessions.pop(session_id, None)

    def smooth(self, session_id: str, step: str, values: dict[str, float]) -> dict[str, float]:
        previous_step, previous = self._sessions.pop(session_id, (None, {}))
        if previous_step != step:
            previous = {}
        out = {k: self.alpha * v + (1 - self.alpha) * previous[k] if k in previous else v
               for k, v in values.items()}
        self._sessions[session_id] = (step, out)
        while len(self._sessions) > self.max_sessions:
            self._sessions.popitem(last=False)
        return dict(out)
