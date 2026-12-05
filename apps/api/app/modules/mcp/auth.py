"""Built-in OAuth 2.1 authorization server for the MCP connector.

The official SDK serves discovery, /authorize, /token, /register and /revoke and checks
PKCE, redirect URIs and client credentials. This provider only stores and looks up
grants. The resource owner is whoever approves the request on the consent page while
signed in to Second Brain. Every secret is stored as a SHA-256 hash.
"""

import hashlib
import secrets
from datetime import UTC, datetime, timedelta
from typing import Any

from pydantic import AnyUrl
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.models import MCPOAuthClient, MCPOAuthToken
from mcp.server.auth.provider import (
    AccessToken,
    AuthorizationCode,
    AuthorizationParams,
    RefreshToken,
    TokenError,
)
from mcp.shared.auth import OAuthClientInformationFull, OAuthToken

SCOPES = ["brain:read", "brain:write", "fitness:read", "fitness:write"]
TTL = {
    "request": timedelta(minutes=10),
    "code": timedelta(minutes=5),
    "access": timedelta(hours=1),
    "refresh": timedelta(days=30),
}


def digest(secret: str) -> str:
    return hashlib.sha256(secret.encode()).hexdigest()


def now() -> datetime:
    return datetime.now(UTC)


def aware(value: datetime) -> datetime:
    # SQLite drops tzinfo; PostgreSQL keeps it.
    return value if value.tzinfo else value.replace(tzinfo=UTC)


async def issue(
    db: AsyncSession,
    kind: str,
    client_id: str,
    user_id: str | None,
    scopes: list[str],
    data: dict[str, Any] | None = None,
) -> tuple[str, MCPOAuthToken]:
    """Store a new grant and return its secret; the caller commits."""
    await db.execute(delete(MCPOAuthToken).where(MCPOAuthToken.expires_at < now()))
    secret = secrets.token_urlsafe(32)
    row = MCPOAuthToken(
        token_hash=digest(secret),
        kind=kind,
        client_id=client_id,
        user_id=user_id,
        scopes=scopes,
        data=data or {},
        expires_at=now() + TTL[kind],
    )
    db.add(row)
    return secret, row


async def find(db: AsyncSession, kind: str, secret: str) -> MCPOAuthToken | None:
    row = await db.scalar(
        select(MCPOAuthToken).where(
            MCPOAuthToken.token_hash == digest(secret), MCPOAuthToken.kind == kind
        )
    )
    return row if row is not None and aware(row.expires_at) > now() else None


async def token_pair(
    db: AsyncSession, client_id: str, user_id: str, scopes: list[str], resource: str | None
) -> OAuthToken:
    access, _ = await issue(db, "access", client_id, user_id, scopes, {"resource": resource})
    refresh, _ = await issue(db, "refresh", client_id, user_id, scopes, {"resource": resource})
    await db.commit()
    return OAuthToken(
        access_token=access,
        expires_in=int(TTL["access"].total_seconds()),
        scope=" ".join(scopes),
        refresh_token=refresh,
    )


class Provider:
    def __init__(self, sessions: async_sessionmaker[AsyncSession], consent_url: str) -> None:
        self.sessions = sessions
        self.consent_url = consent_url

    async def get_client(self, client_id: str) -> OAuthClientInformationFull | None:
        async with self.sessions() as db:
            row = await db.get(MCPOAuthClient, client_id)
            return OAuthClientInformationFull.model_validate(row.info) if row else None

    async def register_client(self, client_info: OAuthClientInformationFull) -> None:
        async with self.sessions() as db:
            db.add(
                MCPOAuthClient(
                    client_id=str(client_info.client_id), info=client_info.model_dump(mode="json")
                )
            )
            await db.commit()

    async def authorize(
        self, client: OAuthClientInformationFull, params: AuthorizationParams
    ) -> str:
        # Park the request; the signed-in user approves or denies it on the consent page.
        async with self.sessions() as db:
            secret, _ = await issue(
                db,
                "request",
                str(client.client_id),
                None,
                params.scopes or SCOPES,
                params.model_dump(mode="json"),
            )
            await db.commit()
        return f"{self.consent_url}?request={secret}"

    async def load_authorization_code(
        self, client: OAuthClientInformationFull, authorization_code: str
    ) -> AuthorizationCode | None:
        async with self.sessions() as db:
            row = await find(db, "code", authorization_code)
            if row is None or row.client_id != client.client_id:
                return None
            return AuthorizationCode(
                code=authorization_code,
                scopes=row.scopes,
                expires_at=aware(row.expires_at).timestamp(),
                client_id=row.client_id,
                code_challenge=str(row.data["code_challenge"]),
                redirect_uri=AnyUrl(str(row.data["redirect_uri"])),
                redirect_uri_provided_explicitly=bool(row.data["redirect_uri_provided_explicitly"]),
                resource=row.data.get("resource"),
                subject=row.user_id,
            )

    async def exchange_authorization_code(
        self, client: OAuthClientInformationFull, authorization_code: AuthorizationCode
    ) -> OAuthToken:
        async with self.sessions() as db:
            used = await db.execute(
                delete(MCPOAuthToken).where(
                    MCPOAuthToken.token_hash == digest(authorization_code.code),
                    MCPOAuthToken.kind == "code",
                )
            )
            if used.rowcount != 1 or authorization_code.subject is None:  # type: ignore[attr-defined]
                raise TokenError("invalid_grant", "authorization code was already used")
            return await token_pair(
                db,
                str(client.client_id),
                authorization_code.subject,
                authorization_code.scopes,
                authorization_code.resource,
            )

    async def load_refresh_token(
        self, client: OAuthClientInformationFull, refresh_token: str
    ) -> RefreshToken | None:
        async with self.sessions() as db:
            row = await find(db, "refresh", refresh_token)
            if row is None or row.client_id != client.client_id:
                return None
            return RefreshToken(
                token=refresh_token,
                client_id=row.client_id,
                scopes=row.scopes,
                expires_at=int(aware(row.expires_at).timestamp()),
                resource=row.data.get("resource"),
                subject=row.user_id,
            )

    async def exchange_refresh_token(
        self, client: OAuthClientInformationFull, refresh_token: RefreshToken, scopes: list[str]
    ) -> OAuthToken:
        async with self.sessions() as db:
            used = await db.execute(
                delete(MCPOAuthToken).where(
                    MCPOAuthToken.token_hash == digest(refresh_token.token),
                    MCPOAuthToken.kind == "refresh",
                )
            )
            if used.rowcount != 1 or refresh_token.subject is None:  # type: ignore[attr-defined]
                raise TokenError("invalid_grant", "refresh token was already used")
            return await token_pair(
                db,
                str(client.client_id),
                refresh_token.subject,
                scopes or refresh_token.scopes,
                refresh_token.resource,
            )

    async def load_access_token(self, token: str) -> AccessToken | None:
        async with self.sessions() as db:
            row = await find(db, "access", token)
            if row is None:
                return None
            return AccessToken(
                token=token,
                client_id=row.client_id,
                scopes=row.scopes,
                expires_at=int(aware(row.expires_at).timestamp()),
                resource=row.data.get("resource"),
                subject=row.user_id,
            )

    async def revoke_token(self, token: AccessToken | RefreshToken) -> None:
        # Revoking either token disconnects the whole grant for that client and user.
        async with self.sessions() as db:
            await db.execute(
                delete(MCPOAuthToken).where(
                    MCPOAuthToken.client_id == token.client_id,
                    MCPOAuthToken.user_id == token.subject,
                )
            )
            await db.commit()
