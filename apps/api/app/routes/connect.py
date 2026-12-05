"""Consent and connected-app management for the built-in MCP OAuth server."""

from typing import Literal
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, HTTPException, Response
from mcp.server.auth.provider import AuthorizationParams, construct_redirect_uri
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_async_session
from app.dependencies import get_current_user
from app.models import MCPOAuthClient, MCPOAuthToken, User
from app.modules.mcp.auth import SCOPES, aware, find, issue

router = APIRouter(prefix="/api/connect", tags=["connect"])

Scope = Literal["brain:read", "brain:write", "fitness:read", "fitness:write"]


class ConsentRequest(BaseModel):
    client_name: str
    redirect_host: str
    scopes: list[Scope]


class ConsentDecision(BaseModel):
    approve: bool
    scopes: list[Scope] = Field(default_factory=list, max_length=len(SCOPES))


class ConsentResult(BaseModel):
    redirect_url: str


class Connection(BaseModel):
    client_id: str
    client_name: str
    scopes: list[str]
    connected_at: str


async def pending(request: str, session: AsyncSession) -> tuple[MCPOAuthToken, MCPOAuthClient]:
    row = await find(session, "request", request)
    client = await session.get(MCPOAuthClient, row.client_id) if row else None
    if row is None or client is None:
        raise HTTPException(404, "This sign-in request has expired. Start again from the app.")
    return row, client


def client_name(client: MCPOAuthClient) -> str:
    return str(client.info.get("client_name") or "Unnamed app")


@router.get("/requests/{request}", response_model=ConsentRequest)
async def get_request(
    request: str,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_async_session),
) -> ConsentRequest:
    row, client = await pending(request, session)
    params = AuthorizationParams.model_validate(row.data)
    return ConsentRequest(
        client_name=client_name(client),
        redirect_host=urlparse(str(params.redirect_uri)).netloc,
        scopes=[scope for scope in row.scopes if scope in SCOPES],
    )


@router.post("/requests/{request}", response_model=ConsentResult)
async def decide(
    request: str,
    data: ConsentDecision,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_async_session),
) -> ConsentResult:
    row, _ = await pending(request, session)
    params = AuthorizationParams.model_validate(row.data)
    await session.delete(row)
    if not data.approve:
        await session.commit()
        return ConsentResult(
            redirect_url=construct_redirect_uri(
                str(params.redirect_uri), error="access_denied", state=params.state
            )
        )
    scopes: list[str] = [scope for scope in row.scopes if scope in data.scopes]
    if not scopes:
        raise HTTPException(422, "Choose at least one permission")
    code, _ = await issue(
        session,
        "code",
        row.client_id,
        user.id,
        scopes,
        {
            "code_challenge": params.code_challenge,
            "redirect_uri": str(params.redirect_uri),
            "redirect_uri_provided_explicitly": params.redirect_uri_provided_explicitly,
            "resource": params.resource,
        },
    )
    await session.commit()
    return ConsentResult(
        redirect_url=construct_redirect_uri(str(params.redirect_uri), code=code, state=params.state)
    )


@router.get("/connections", response_model=list[Connection])
async def connections(
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_async_session),
) -> list[Connection]:
    rows = await session.execute(
        select(MCPOAuthToken, MCPOAuthClient)
        .join(MCPOAuthClient, MCPOAuthClient.client_id == MCPOAuthToken.client_id)
        .where(MCPOAuthToken.user_id == user.id, MCPOAuthToken.kind == "refresh")
        .order_by(MCPOAuthToken.created_at.desc())
    )
    latest: dict[str, Connection] = {}
    for token, client in rows:
        latest.setdefault(
            client.client_id,
            Connection(
                client_id=client.client_id,
                client_name=client_name(client),
                scopes=token.scopes,
                connected_at=aware(token.created_at).isoformat(),
            ),
        )
    return list(latest.values())


@router.delete("/connections/{client_id}", status_code=204, response_class=Response)
async def disconnect(
    client_id: str,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_async_session),
) -> Response:
    await session.execute(
        delete(MCPOAuthToken).where(
            MCPOAuthToken.client_id == client_id, MCPOAuthToken.user_id == user.id
        )
    )
    await session.commit()
    return Response(status_code=204)
