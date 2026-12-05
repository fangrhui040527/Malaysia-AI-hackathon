"""Hi3D MCP client for the service: OAuth 2.1 (dynamic client registration + PKCE, public client) and
MCP JSON-RPC over streamable HTTP. Tokens stay on this machine (store file); the browser never sees them."""
import base64
import hashlib
import json
import secrets
import sqlite3
import ssl
import threading
import time
from contextlib import closing
from pathlib import Path
from urllib.parse import urlencode, urlsplit

import httpx
import truststore

DEFAULT_URL = "https://agent.hi3d.ai/mcp"
DEFAULT_STORE = Path(__file__).resolve().parents[1] / ".hi3d" / "session.json"
SCOPES = ("account:read", "generation:create", "task:read")
PROTOCOL = "2025-06-18"
PENDING_TTL_S = 600
RESOURCE_META_TIMEOUT_S = 10


class Hi3DError(Exception):
    """Rejected login or an MCP/HTTP failure. Message is safe to show (no tokens)."""


class Hi3DNotConnected(Hi3DError):
    """No usable login: the user must connect (again)."""


class Hi3DClient:
    def __init__(self, url: str = DEFAULT_URL, store: Path = DEFAULT_STORE, transport: httpx.BaseTransport | None = None):
        self.url = url
        self.store = Path(store)
        # OS trust store, so TLS works behind antivirus/proxy certificates the bundled CA list lacks.
        verify = truststore.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
        self.http = httpx.Client(transport=transport, verify=verify, timeout=60, follow_redirects=False)
        self.lock = threading.RLock()
        self.pending: dict[str, dict] = {}
        self.meta: dict | None = None
        self.session_id: str | None = None
        self.next_id = 0
        self.state = self._load()

    # ---------- persistence ----------
    def _load(self) -> dict:
        try:
            return json.loads(self.store.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {"clients": {}, "token": None}

    def _save(self):
        self.store.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.store.with_suffix(".tmp")
        tmp.write_text(json.dumps(self.state), encoding="utf-8")
        tmp.replace(self.store)

    # ---------- OAuth ----------
    def _discover(self) -> dict:
        if self.meta:
            return self.meta
        parts = urlsplit(self.url)
        origin = f"{parts.scheme}://{parts.netloc}"
        try:
            resource = self._get_json(f"{origin}/.well-known/oauth-protected-resource{parts.path}",
                                      timeout=RESOURCE_META_TIMEOUT_S)
        except Hi3DError:
            # agent.hi3d.ai sends headers for this document but no body; its auth server is the MCP origin.
            resource = {"authorization_servers": [origin]}
        issuer = resource["authorization_servers"][0].rstrip("/")
        server = self._get_json(f"{issuer}/.well-known/oauth-authorization-server")
        if "S256" not in server.get("code_challenge_methods_supported", ["S256"]):
            raise Hi3DError("Hi3D login does not support PKCE S256")
        scopes = [s for s in resource.get("scopes_supported", SCOPES) if s in SCOPES] or list(SCOPES)
        self.meta = {**server, "scopes": scopes}
        return self.meta

    def _get_json(self, url: str, timeout: float | None = None) -> dict:
        try:
            r = self.http.get(url, timeout=timeout or self.http.timeout)
            r.raise_for_status()
            return r.json()
        except (httpx.HTTPError, ValueError) as exc:
            raise Hi3DError(f"Hi3D discovery failed ({urlsplit(url).path})") from exc

    def _client_id(self, redirect_uri: str) -> str:
        known = self.state["clients"].get(redirect_uri)
        if known:
            return known
        meta = self._discover()
        r = self.http.post(meta["registration_endpoint"], json={
            "client_name": "CueLab Spine (local)", "redirect_uris": [redirect_uri],
            "grant_types": ["authorization_code", "refresh_token"], "response_types": ["code"],
            "token_endpoint_auth_method": "none", "scope": " ".join(meta["scopes"]),
        })
        if r.status_code not in (200, 201):
            raise Hi3DError(f"Hi3D client registration failed (HTTP {r.status_code})")
        client_id = r.json()["client_id"]
        self.state["clients"][redirect_uri] = client_id
        self._save()
        return client_id

    def start_auth(self, redirect_uri: str) -> str:
        """Returns the hi3d.ai login URL to send the browser to."""
        with self.lock:
            meta = self._discover()
            client_id = self._client_id(redirect_uri)
            verifier = secrets.token_urlsafe(48)
            challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
            state = secrets.token_urlsafe(24)
            now = time.time()
            self.pending = {k: v for k, v in self.pending.items() if now - v["at"] < PENDING_TTL_S}
            self.pending[state] = {"verifier": verifier, "redirect_uri": redirect_uri, "client_id": client_id, "at": now}
            return meta["authorization_endpoint"] + "?" + urlencode({
                "response_type": "code", "client_id": client_id, "redirect_uri": redirect_uri,
                "scope": " ".join(meta["scopes"]), "state": state, "code_challenge": challenge,
                "code_challenge_method": "S256", "resource": self.url,
            })

    def finish_auth(self, code: str, state: str):
        with self.lock:
            p = self.pending.pop(state, None)
            if not p or time.time() - p["at"] > PENDING_TTL_S:
                raise Hi3DError("Login expired or did not start here. Click Connect again.")
            self._token_request({
                "grant_type": "authorization_code", "code": code, "redirect_uri": p["redirect_uri"],
                "client_id": p["client_id"], "code_verifier": p["verifier"], "resource": self.url,
            }, p["client_id"])
            self.session_id = None  # new login, new MCP session

    def _token_request(self, form: dict, client_id: str):
        r = self.http.post(self._discover()["token_endpoint"], data=form)
        if r.status_code != 200:
            raise Hi3DError(f"Hi3D token request failed (HTTP {r.status_code})")
        tok = r.json()
        old = self.state.get("token") or {}
        self.state["token"] = {
            "access_token": tok["access_token"],
            "refresh_token": tok.get("refresh_token", old.get("refresh_token")),
            "expires_at": time.time() + float(tok.get("expires_in", 3600)),
            "client_id": client_id, "scope": tok.get("scope"),
        }
        self._save()

    def _refresh(self) -> bool:
        tok = self.state.get("token")
        if not tok or not tok.get("refresh_token"):
            return False
        try:
            self._token_request({"grant_type": "refresh_token", "refresh_token": tok["refresh_token"],
                                 "client_id": tok["client_id"], "resource": self.url}, tok["client_id"])
            return True
        except Hi3DError:
            self.state["token"] = None
            self._save()
            return False

    def status(self) -> dict:
        tok = self.state.get("token")
        return {"connected": bool(tok), "server": self.url,
                "expires_in_s": max(0, int(tok["expires_at"] - time.time())) if tok else None,
                "scope": tok.get("scope") if tok else None}

    def disconnect(self):
        with self.lock:
            tok = self.state.get("token")
            if tok and self.meta and self.meta.get("revocation_endpoint"):
                try:
                    self.http.post(self.meta["revocation_endpoint"], data={
                        "token": tok.get("refresh_token") or tok["access_token"], "client_id": tok["client_id"]})
                except httpx.HTTPError:
                    pass
            self.state["token"] = None
            self.session_id = None
            self._save()

    # ---------- MCP ----------
    def _post(self, message: dict) -> httpx.Response:
        tok = self.state.get("token")
        if not tok:
            raise Hi3DNotConnected("Hi3D is not connected")
        if tok["expires_at"] - time.time() < 30:
            self._refresh()
            tok = self.state.get("token")
            if not tok:
                raise Hi3DNotConnected("Hi3D login expired. Connect again.")
        headers = {"authorization": f"Bearer {tok['access_token']}", "content-type": "application/json",
                   "accept": "application/json, text/event-stream"}
        if self.session_id:
            headers |= {"mcp-session-id": self.session_id, "mcp-protocol-version": PROTOCOL}
        try:
            return self.http.post(self.url, json=message, headers=headers)
        except httpx.HTTPError as exc:
            raise Hi3DError("Cannot reach Hi3D") from exc

    def _send(self, message: dict, retry=True) -> httpx.Response:
        r = self._post(message)
        if r.status_code == 401 and retry:
            if not self._refresh():
                raise Hi3DNotConnected("Hi3D login expired. Connect again.")
            return self._send(message, retry=False)
        if r.status_code == 401:
            raise Hi3DNotConnected("Hi3D rejected the login. Connect again.")
        return r

    def _rpc(self, method: str, params: dict | None = None):
        self.next_id += 1
        msg = {"jsonrpc": "2.0", "id": self.next_id, "method": method, **({"params": params} if params is not None else {})}
        r = self._send(msg)
        if r.status_code == 404 and self.session_id:  # server dropped the MCP session
            self.session_id = None
            self._initialize()
            r = self._send(msg)
        if r.status_code >= 400:
            raise Hi3DError(f"Hi3D {method} failed (HTTP {r.status_code})")
        if method == "initialize" and r.headers.get("mcp-session-id"):
            self.session_id = r.headers["mcp-session-id"]
        reply = _parse_reply(r, msg["id"])
        if "error" in reply:
            raise Hi3DError(f"Hi3D {method} error: {reply['error'].get('message', 'unknown')}")
        return reply["result"]

    def _initialize(self):
        self._rpc("initialize", {"protocolVersion": PROTOCOL, "capabilities": {},
                                 "clientInfo": {"name": "cuelab-spine", "version": "1.0"}})
        self._send({"jsonrpc": "2.0", "method": "notifications/initialized"})

    def _ensure_session(self):
        if not self.state.get("token"):
            raise Hi3DNotConnected("Hi3D is not connected")
        if not self.session_id:
            self._initialize()

    def list_tools(self) -> list[dict]:
        with self.lock:
            self._ensure_session()
            tools, cursor = [], None
            while True:
                page = self._rpc("tools/list", {"cursor": cursor} if cursor else {})
                tools += page.get("tools", [])
                cursor = page.get("nextCursor")
                if not cursor:
                    return tools

    def call_tool(self, name: str, arguments: dict) -> dict:
        if name == "cuelab_saved_skeleton":
            # Optional offline replay. Never forward this request to Hi3D.
            path = self.store.with_name("saved-skeleton.json")
            try:
                replay = json.loads(path.read_text(encoding="utf-8"))
            except FileNotFoundError:
                replay = None
            except (OSError, ValueError) as exc:
                raise Hi3DError("Couldn't read the saved skeleton on this device.") from exc
            return {"structuredContent": {"replay": replay}}
        if name in ("cuelab_pose_budget", "cuelab_reserve_pose_gif"):
            return {"structuredContent": self._pose_budget(name == "cuelab_reserve_pose_gif")}
        with self.lock:
            self._ensure_session()
            return self._rpc("tools/call", {"name": name, "arguments": arguments})

    def _pose_budget(self, reserve: bool) -> dict:
        # Local to the webcam test. Reserve the entire six-task estimate
        # atomically across tabs/restarts before making any paid calls.
        self.store.parent.mkdir(parents=True, exist_ok=True)
        with closing(sqlite3.connect(self.store.with_name("pose-credits.db"))) as db, db:
            db.execute("CREATE TABLE IF NOT EXISTS reservations (credits INTEGER NOT NULL)")
            if reserve:
                db.execute("BEGIN IMMEDIATE")
            remaining = 100 - db.execute("SELECT COALESCE(SUM(credits), 0) FROM reservations").fetchone()[0]
            if reserve:
                if remaining < 45:
                    raise Hi3DError(f"Only {remaining} credits remain in the 100-credit webcam test budget.")
                db.execute("INSERT INTO reservations VALUES (45)")
                remaining -= 45
            return {"remaining": remaining, "reserved": 45 if reserve else 0}


def _parse_reply(r: httpx.Response, msg_id: int) -> dict:
    """A JSON body, or an SSE stream whose data lines carry JSON-RPC messages."""
    try:
        if r.headers.get("content-type", "").startswith("text/event-stream"):
            for block in r.text.split("\n\n"):
                data = "\n".join(line[5:].lstrip() for line in block.splitlines() if line.startswith("data:"))
                if data:
                    msg = json.loads(data)
                    if msg.get("id") == msg_id:
                        return msg
            raise ValueError("no reply in stream")
        return r.json()
    except ValueError as exc:
        raise Hi3DError("Hi3D sent an unreadable reply") from exc
