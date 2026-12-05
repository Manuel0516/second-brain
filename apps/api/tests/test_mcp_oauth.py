"""The built-in OAuth flow ChatGPT follows: register, consent, token, refresh, revoke."""

import base64
import hashlib
from collections.abc import AsyncIterator
from typing import Any
from urllib.parse import parse_qs, urlparse

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker

from app.config import Settings
from app.models import User
from app.modules.mcp.server import create_server, transport
from app.security import generate_jwt

REDIRECT = "https://chatgpt.com/connector_platform_oauth_redirect"
VERIFIER = "v" * 64
CHALLENGE = (
    base64.urlsafe_b64encode(hashlib.sha256(VERIFIER.encode()).digest()).rstrip(b"=").decode()
)


@pytest.fixture
async def oauth(test_engine: AsyncEngine) -> AsyncIterator[AsyncClient]:
    config = Settings(
        mcp_resource_url="http://localhost:8000/api/mcp",
        frontend_url="http://localhost:8000",
        _env_file=None,
    )
    server = create_server(config, async_sessionmaker(test_engine, expire_on_commit=False))
    http_app = transport(server)
    async with server.session_manager.run():
        async with AsyncClient(
            transport=ASGITransport(app=http_app), base_url="http://localhost:8000"
        ) as http:
            http.headers["Accept"] = "application/json, text/event-stream"
            yield http


def query(url: str) -> dict[str, str]:
    return {key: values[0] for key, values in parse_qs(urlparse(url).query).items()}


async def start(oauth: AsyncClient) -> tuple[str, str]:
    """Register like ChatGPT and begin authorization; return client_id and consent request."""
    registered = await oauth.post(
        "/register",
        json={
            "redirect_uris": [REDIRECT],
            "token_endpoint_auth_method": "none",
            "grant_types": ["authorization_code", "refresh_token"],
            "client_name": "ChatGPT",
        },
    )
    assert registered.status_code == 201, registered.text
    client_id = registered.json()["client_id"]
    response = await oauth.get(
        "/authorize",
        params={
            "response_type": "code",
            "client_id": client_id,
            "redirect_uri": REDIRECT,
            "code_challenge": CHALLENGE,
            "code_challenge_method": "S256",
            "state": "xyz",
            "scope": "brain:read brain:write fitness:read",
            "resource": "http://localhost:8000/api/mcp",
        },
    )
    assert response.status_code == 302, response.text
    location = response.headers["location"]
    assert location.startswith("http://localhost:8000/connect?")
    return client_id, query(location)["request"]


async def decide(client: AsyncClient, user: User, request: str, body: dict[str, Any]) -> Any:
    client.cookies.set("access_token", generate_jwt(user.id, "access", 5))
    return await client.post(f"/api/connect/requests/{request}", json=body)


async def tool_call(oauth: AsyncClient, token: str) -> int:
    response = await oauth.post(
        "/api/mcp",
        headers={"Authorization": f"Bearer {token}"},
        json={"jsonrpc": "2.0", "id": 1, "method": "tools/list", "params": {}},
    )
    return response.status_code


@pytest.mark.anyio
async def test_discovery_advertises_built_in_authorization_server(oauth: AsyncClient) -> None:
    resource = (await oauth.get("/.well-known/oauth-protected-resource/api/mcp")).json()
    assert resource["authorization_servers"] == ["http://localhost:8000/"]
    metadata = (await oauth.get("/.well-known/oauth-authorization-server")).json()
    assert metadata["code_challenge_methods_supported"] == ["S256"]
    assert metadata["registration_endpoint"] == "http://localhost:8000/register"


@pytest.mark.anyio
async def test_consent_requires_a_signed_in_user(oauth: AsyncClient, client: AsyncClient) -> None:
    _, request = await start(oauth)
    assert (await client.get(f"/api/connect/requests/{request}")).status_code == 401


@pytest.mark.anyio
async def test_full_chatgpt_flow_with_narrowed_scopes_refresh_and_disconnect(
    oauth: AsyncClient, client: AsyncClient, test_user: User
) -> None:
    client_id, request = await start(oauth)
    client.cookies.set("access_token", generate_jwt(test_user.id, "access", 5))
    shown = (await client.get(f"/api/connect/requests/{request}")).json()
    assert shown == {
        "client_name": "ChatGPT",
        "redirect_host": "chatgpt.com",
        "scopes": ["brain:read", "brain:write", "fitness:read"],
    }
    decision = await decide(client, test_user, request, {"approve": True, "scopes": ["brain:read"]})
    redirect = decision.json()["redirect_url"]
    assert redirect.startswith(REDIRECT) and query(redirect)["state"] == "xyz"
    exchange = {
        "grant_type": "authorization_code",
        "code": query(redirect)["code"],
        "redirect_uri": REDIRECT,
        "client_id": client_id,
        "code_verifier": VERIFIER,
    }
    tokens = (await oauth.post("/token", data=exchange)).json()
    assert tokens["scope"] == "brain:read"
    assert await tool_call(oauth, tokens["access_token"]) == 200
    assert (await oauth.post("/token", data=exchange)).status_code == 400  # code is single-use

    refresh = {
        "grant_type": "refresh_token",
        "refresh_token": tokens["refresh_token"],
        "client_id": client_id,
    }
    renewed = (await oauth.post("/token", data=refresh)).json()
    assert await tool_call(oauth, renewed["access_token"]) == 200
    assert (await oauth.post("/token", data=refresh)).status_code == 400  # rotated

    connections = (await client.get("/api/connect/connections")).json()
    assert [(item["client_name"], item["scopes"]) for item in connections] == [
        ("ChatGPT", ["brain:read"])
    ]
    assert (await client.delete(f"/api/connect/connections/{client_id}")).status_code == 204
    assert await tool_call(oauth, renewed["access_token"]) == 401
    assert (await client.get("/api/connect/connections")).json() == []


@pytest.mark.anyio
async def test_wrong_pkce_verifier_and_denial_issue_no_tokens(
    oauth: AsyncClient, client: AsyncClient, test_user: User
) -> None:
    client_id, request = await start(oauth)
    redirect = (
        await decide(client, test_user, request, {"approve": True, "scopes": ["brain:read"]})
    ).json()["redirect_url"]
    stolen = await oauth.post(
        "/token",
        data={
            "grant_type": "authorization_code",
            "code": query(redirect)["code"],
            "redirect_uri": REDIRECT,
            "client_id": client_id,
            "code_verifier": "w" * 64,
        },
    )
    assert stolen.status_code == 400
    _, request = await start(oauth)
    denied = (await decide(client, test_user, request, {"approve": False})).json()
    assert query(denied["redirect_url"])["error"] == "access_denied"
    assert (await decide(client, test_user, request, {"approve": True})).status_code == 404


@pytest.mark.anyio
async def test_approval_needs_at_least_one_requested_scope(
    oauth: AsyncClient, client: AsyncClient, test_user: User
) -> None:
    _, request = await start(oauth)
    response = await decide(client, test_user, request, {"approve": True, "scopes": []})
    assert response.status_code == 422
