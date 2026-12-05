"""Hi3D MCP client: OAuth (dynamic registration + PKCE) and MCP over streamable HTTP, against a fake server."""
import base64
import hashlib
import json
from urllib.parse import parse_qs, urlparse

import httpx
import pytest
from fastapi.testclient import TestClient

from spine_service.app import create_app
from spine_service.hi3d import Hi3DClient, Hi3DError
from spine_service.pipeline import Pipeline
from spine_service.status import DEFAULT_THRESHOLDS, load_thresholds

MCP = "https://agent.example/mcp"
REDIRECT = "http://127.0.0.1:8001/hi3d/callback"


class FakeHi3D:
    """Just enough of agent.hi3d.ai: discovery, registration, token, and a JSON-RPC MCP endpoint."""

    def __init__(self, sse=False, resource_meta_broken=False):
        self.sse = sse
        self.resource_meta_broken = resource_meta_broken
        self.registered = []
        self.token_requests = []
        self.access = "at-1"
        self.expire_next = False
        self.calls = []

    def handler(self, req: httpx.Request) -> httpx.Response:
        url = str(req.url)
        if url == "https://agent.example/.well-known/oauth-protected-resource/mcp":
            if self.resource_meta_broken:  # the real server sends headers, then no body
                raise httpx.RemoteProtocolError("peer closed connection without sending complete message body")
            return httpx.Response(200, json={"resource": MCP, "authorization_servers": ["https://agent.example"],
                                             "scopes_supported": ["account:read", "generation:create", "task:read"]})
        if url == "https://agent.example/.well-known/oauth-authorization-server":
            return httpx.Response(200, json={
                "issuer": "https://agent.example", "authorization_endpoint": "https://www.example/authorize",
                "token_endpoint": "https://www.example/token", "registration_endpoint": "https://www.example/register",
                "code_challenge_methods_supported": ["S256"]})
        if url == "https://www.example/register":
            body = json.loads(req.content)
            self.registered.append(body)
            return httpx.Response(201, json={"client_id": f"client-{len(self.registered)}", **body})
        if url == "https://www.example/token":
            form = parse_qs(req.content.decode())
            self.token_requests.append({k: v[0] for k, v in form.items()})
            if form["grant_type"][0] == "authorization_code":
                return httpx.Response(200, json={"access_token": "at-1", "refresh_token": "rt-1", "expires_in": 3600})
            self.access = "at-2"
            return httpx.Response(200, json={"access_token": "at-2", "refresh_token": "rt-2", "expires_in": 3600})
        if url == MCP:
            if req.headers.get("authorization") != f"Bearer {self.access}" or self.expire_next:
                self.expire_next = False
                return httpx.Response(401, json={"code": "AUTH_REQUIRED"},
                                      headers={"www-authenticate": 'Bearer resource_metadata="x"'})
            msg = json.loads(req.content)
            self.calls.append(msg)
            if "id" not in msg:
                return httpx.Response(202)
            result = {
                "initialize": {"protocolVersion": "2025-06-18", "capabilities": {"tools": {}},
                               "serverInfo": {"name": "fake-hi3d", "version": "1"}},
                "tools/list": {"tools": [{"name": "create_generation", "description": "Make a 3D model",
                                          "inputSchema": {"type": "object"}}]},
                "tools/call": {"content": [{"type": "text", "text": "task 42 queued"}]},
            }[msg["method"]]
            reply = {"jsonrpc": "2.0", "id": msg["id"], "result": result}
            headers = {"mcp-session-id": "sess-1"} if msg["method"] == "initialize" else {}
            if self.sse:
                text = f"event: message\ndata: {json.dumps(reply)}\n\n"
                return httpx.Response(200, text=text, headers={**headers, "content-type": "text/event-stream"})
            return httpx.Response(200, json=reply, headers=headers)
        return httpx.Response(404)


def make(tmp_path, fake):
    return Hi3DClient(MCP, store=tmp_path / "hi3d.json", transport=httpx.MockTransport(fake.handler))


def test_old_tabs_never_receive_a_previous_skeleton(tmp_path):
    fake = FakeHi3D()
    client = make(tmp_path, fake)
    args = {"path": "hi3d.json"}
    assert client.call_tool("cuelab_saved_skeleton", args)["structuredContent"]["replay"] is None
    replay = {"label": "Example", "gif": "data:image/gif;base64,R0lGODlh"}
    (tmp_path / "saved-skeleton.json").write_text(json.dumps(replay))
    assert client.call_tool("cuelab_saved_skeleton", args)["structuredContent"]["replay"] is None
    assert not fake.calls and not (tmp_path / "pose-credits.db").exists()


def test_old_webcam_tabs_cannot_reserve_credits(tmp_path):
    fake = FakeHi3D()
    client = make(tmp_path, fake)
    for name in ("cuelab_pose_budget", "cuelab_reserve_pose_gif"):
        with pytest.raises(Hi3DError, match="disabled"):
            client.call_tool(name, {})
    assert not fake.calls and not (tmp_path / "pose-credits.db").exists()


def connect(client):
    url = client.start_auth(REDIRECT)
    q = {k: v[0] for k, v in parse_qs(urlparse(url).query).items()}
    client.finish_auth("code-1", q["state"])
    return q


def test_auth_url_registers_a_public_client_and_uses_pkce(tmp_path):
    fake = FakeHi3D()
    client = make(tmp_path, fake)
    url = client.start_auth(REDIRECT)
    assert url.startswith("https://www.example/authorize?")
    q = {k: v[0] for k, v in parse_qs(urlparse(url).query).items()}
    assert q["response_type"] == "code" and q["client_id"] == "client-1" and q["redirect_uri"] == REDIRECT
    assert q["code_challenge_method"] == "S256" and q["resource"] == MCP
    assert set(q["scope"].split()) == {"account:read", "generation:create", "task:read"}
    reg = fake.registered[0]
    assert reg["redirect_uris"] == [REDIRECT] and reg["token_endpoint_auth_method"] == "none"
    # Registration is reused for the same redirect URI.
    client.start_auth(REDIRECT)
    assert len(fake.registered) == 1


def test_broken_resource_metadata_falls_back_to_the_mcp_origin(tmp_path):
    fake = FakeHi3D(resource_meta_broken=True)
    client = make(tmp_path, fake)
    url = client.start_auth(REDIRECT)
    assert url.startswith("https://www.example/authorize?")
    q = {k: v[0] for k, v in parse_qs(urlparse(url).query).items()}
    assert set(q["scope"].split()) == {"account:read", "generation:create", "task:read"}


def test_finish_auth_exchanges_code_with_the_matching_verifier(tmp_path):
    fake = FakeHi3D()
    client = make(tmp_path, fake)
    q = connect(client)
    tok = fake.token_requests[0]
    assert tok["grant_type"] == "authorization_code" and tok["code"] == "code-1"
    assert tok["client_id"] == "client-1" and tok["redirect_uri"] == REDIRECT
    digest = base64.urlsafe_b64encode(hashlib.sha256(tok["code_verifier"].encode()).digest()).rstrip(b"=").decode()
    assert digest == q["code_challenge"]
    assert client.status()["connected"] is True
    # Tokens persist for the next service start.
    assert make(tmp_path, fake).status()["connected"] is True


def test_unknown_state_is_rejected(tmp_path):
    client = make(tmp_path, FakeHi3D())
    client.start_auth(REDIRECT)
    with pytest.raises(Hi3DError):
        client.finish_auth("code-1", "forged-state")


@pytest.mark.parametrize("sse", [False, True])
def test_list_and_call_tools_over_json_or_sse(tmp_path, sse):
    fake = FakeHi3D(sse=sse)
    client = make(tmp_path, fake)
    connect(client)
    tools = client.list_tools()
    assert [t["name"] for t in tools] == ["create_generation"]
    assert [c["method"] for c in fake.calls[:3]] == ["initialize", "notifications/initialized", "tools/list"]
    result = client.call_tool("create_generation", {"prompt": "spine"})
    assert result["content"][0]["text"] == "task 42 queued"
    assert fake.calls[-1]["params"] == {"name": "create_generation", "arguments": {"prompt": "spine"}}


def test_expired_access_token_is_refreshed_once(tmp_path):
    fake = FakeHi3D()
    client = make(tmp_path, fake)
    connect(client)
    client.list_tools()
    fake.expire_next = True
    assert client.list_tools()[0]["name"] == "create_generation"
    assert fake.token_requests[-1]["grant_type"] == "refresh_token"
    assert fake.token_requests[-1]["refresh_token"] == "rt-1"


def test_not_connected_raises(tmp_path):
    with pytest.raises(Hi3DError):
        make(tmp_path, FakeHi3D()).list_tools()


def test_disconnect_forgets_tokens(tmp_path):
    client = make(tmp_path, FakeHi3D())
    connect(client)
    client.disconnect()
    assert client.status()["connected"] is False
    assert "at-1" not in (tmp_path / "hi3d.json").read_text()


def test_status_never_exposes_tokens(tmp_path):
    client = make(tmp_path, FakeHi3D())
    connect(client)
    assert "at-1" not in json.dumps(client.status()) and "rt-1" not in json.dumps(client.status())


def app_with(tmp_path, fake):
    app = create_app(Pipeline(lambda _: None, load_thresholds(DEFAULT_THRESHOLDS)),
                     hi3d=make(tmp_path, fake))
    return TestClient(app, base_url="http://127.0.0.1:8001")


def test_routes_connect_callback_status_tools(tmp_path):
    fake = FakeHi3D()
    with app_with(tmp_path, fake) as c:
        assert c.get("/hi3d/status").json()["connected"] is False
        assert c.get("/hi3d/tools").status_code == 409
        r = c.get("/hi3d/connect", follow_redirects=False)
        assert r.status_code in (302, 307)
        q = {k: v[0] for k, v in parse_qs(urlparse(r.headers["location"]).query).items()}
        assert q["redirect_uri"] == REDIRECT
        r = c.get("/hi3d/callback", params={"code": "code-1", "state": q["state"]}, follow_redirects=False)
        assert r.status_code in (302, 307) and r.headers["location"] == "/scan/?hi3d=connected"
        assert c.get("/hi3d/status").json()["connected"] is True
        assert c.get("/hi3d/tools").json()["tools"][0]["name"] == "create_generation"


def test_connect_returns_to_the_dashboard_page_it_came_from(tmp_path):
    with app_with(tmp_path, FakeHi3D()) as c:
        r = c.get("/hi3d/connect", params={"next": "/app/reports.html"}, follow_redirects=False)
        q = {k: v[0] for k, v in parse_qs(urlparse(r.headers["location"]).query).items()}
        r = c.get("/hi3d/callback", params={"code": "code-1", "state": q["state"]}, follow_redirects=False)
        assert r.headers["location"] == "/app/reports.html?hi3d=connected"
        # The return page is used once: the next login goes back to the scan page.
        r = c.get("/hi3d/callback", params={"error": "access_denied"}, follow_redirects=False)
        assert r.headers["location"] == "/scan/?hi3d=error"


def test_connect_ignores_a_return_page_outside_cuelab(tmp_path):
    with app_with(tmp_path, FakeHi3D()) as c:
        for bad in ("https://evil.example/", "//evil.example/app/", "/app/../x", "/app/home.html?x=1", "/other/"):
            r = c.get("/hi3d/connect", params={"next": bad}, follow_redirects=False)
            assert r.status_code in (302, 307)
            r = c.get("/hi3d/callback", params={"error": "access_denied"}, follow_redirects=False)
            assert r.headers["location"] == "/scan/?hi3d=error", bad


def test_callback_with_provider_error_does_not_connect(tmp_path):
    with app_with(tmp_path, FakeHi3D()) as c:
        r = c.get("/hi3d/callback", params={"error": "access_denied"}, follow_redirects=False)
        assert r.headers["location"] == "/scan/?hi3d=error"
        assert c.get("/hi3d/status").json()["connected"] is False


def test_tool_call_route_refuses_other_origins(tmp_path):
    fake = FakeHi3D()
    with app_with(tmp_path, fake) as c:
        r = c.get("/hi3d/connect", follow_redirects=False)
        state = parse_qs(urlparse(r.headers["location"]).query)["state"][0]
        c.get("/hi3d/callback", params={"code": "code-1", "state": state}, follow_redirects=False)
        body = {"name": "create_generation", "arguments": {}}
        assert c.post("/hi3d/call", json=body, headers={"origin": "https://evil.example"}).status_code == 403
        ok = c.post("/hi3d/call", json=body, headers={"origin": "http://127.0.0.1:8001"})
        assert ok.status_code == 200 and ok.json()["content"][0]["text"] == "task 42 queued"
