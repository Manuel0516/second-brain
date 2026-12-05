# 0285 — Built-in OAuth sign-in and ChatGPT tunnel for the MCP connector

Date: 2026-12-05
Status: accepted (deployed to the VPS and linked from ChatGPT on 2026-12-05)

## What changed
- Second Brain is now its own OAuth 2.1 authorization server for `/api/mcp`. The
  external identity provider mode (JWKS verification, `MCP_ISSUER_URL`,
  `MCP_JWKS_URL`, `MCP_SUBJECT_USERS`) is removed.
- New consent page `/connect`: sign in with the normal account, choose permissions,
  Allow or Deny.
- New **Connected AI apps** card in Settings → AI assistant: lists connected apps and
  disconnects them.
- nginx forwards the OAuth paths (`/authorize`, `/token`, `/register`, `/revoke`,
  OAuth well-known documents) to the API.
- `compose.mcp.yaml` now adds an `mcp-tunnel` service (OpenAI `tunnel-client`, pinned by
  `TUNNEL_CLIENT_VERSION`, host networking, outbound only) and derives the MCP
  settings from `APP_HOST`.

## Why
The user wants to connect ChatGPT to Second Brain while keeping the app private: no
third-party login provider and nothing exposed to the internet. Claude.ai was
deliberately left out because Anthropic only connects to publicly reachable servers.

## Files touched
- `apps/api/app/modules/mcp/auth.py` — replaced the JWT verifier with `Provider`, the
  SDK's `OAuthAuthorizationServerProvider`: stores hashed requests, codes, access and
  refresh tokens; single-use codes; refresh rotation; revoke deletes the grant.
- `apps/api/app/models.py`, `apps/api/alembic/versions/041_mcp_oauth.py` —
  `mcp_oauth_clients` and `mcp_oauth_tokens` tables.
- `apps/api/app/routes/connect.py` — consent read/decide and connections list/delete
  under `/api/connect`; registered in `app/main.py`.
- `apps/api/app/modules/mcp/server.py` — `auth_server_provider`, dynamic registration,
  revocation; issuer is the origin of `MCP_RESOURCE_URL`.
- `apps/api/app/config.py` — dropped the three external-provider settings.
- `apps/api/tests/test_mcp.py` — tools use real tokens from the provider;
  unknown, expired and refresh-as-access tokens are rejected.
- `apps/api/tests/test_mcp_oauth.py` — the full flow ChatGPT follows.
- `apps/web/src/pages/ConnectApprove.tsx` (+ test), `apps/web/src/lib/connectScopes.ts`,
  `apps/web/src/modules/settings/ConnectedApps.tsx`, `AISettings.tsx`, `App.tsx`,
  `styles.css` (`.connect-card`) — consent page and connected-apps card.
- `infra/nginx/default.conf`, `compose.mcp.yaml` — routing and tunnel service.
- `docs/chatgpt-mcp-integration.md` — sign-in, configuration, deploy and connect steps.

## How the pieces connect
ChatGPT → tunnel → `https://APP_HOST/api/mcp` returns 401 with protected-resource
metadata → discovery → `/register` → your browser opens `/authorize`, which
`Provider.authorize` parks as a `request` row and redirects to `/connect?request=…` →
the page calls `/api/connect/requests/{id}` with your session → Allow creates a `code`
row and returns ChatGPT's redirect URL → ChatGPT exchanges it at `/token` (the SDK
verifies PKCE and the client) → access + refresh rows → each MCP call is checked by
`Provider.load_access_token`, then `run()` rechecks the user and scope.

## How to modify this later
- Token lifetimes: `TTL` in `app/modules/mcp/auth.py`.
- New permission: add it to `SCOPES` (`auth.py`), the `Scope` literal in
  `routes/connect.py`, and `SCOPE_LABELS` in `apps/web/src/lib/connectScopes.ts`.
- To support Claude.ai later, a public route restricted to Anthropic's published
  outbound addresses would be needed; the OAuth server itself already works for it.
- Live setup: the VPS `.env` sets `MCP_ENABLED`, `TUNNEL_CLIENT_VERSION`,
  `CONTROL_PLANE_TUNNEL_ID`, `CONTROL_PLANE_API_KEY` and
  `COMPOSE_FILE=compose.yaml:compose.mcp.yaml`, so plain `docker compose` commands
  include the tunnel. Verified 2026-12-05: the tunnel discovers and forwards the OAuth
  endpoints, ChatGPT registered, received tokens and called tools through Traefik's
  VPN allowlist. Tunnel health: `curl http://127.0.0.1:18080/readyz` on the VPS.
