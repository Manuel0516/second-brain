# ChatGPT MCP integration

The official Python MCP SDK serves stateless Streamable HTTP at `/api/mcp` inside
FastAPI. It is disabled by default. ChatGPT is an additional client of the existing
application services; no OpenAI SDK, second database, or parallel agent is required.
Second Brain is its own OAuth server and ChatGPT reaches it only through OpenAI's
Secure MCP Tunnel; nothing is exposed to the internet.

## Existing architecture and reuse

React/TypeScript/Vite calls FastAPI, backed by async SQLAlchemy and PostgreSQL with
pgvector. Pages contain Tiptap documents and arbitrary properties; a generic Link
table joins resources. Existing calendar reads expand recurrence and sharing rules.
Fitness stores owned exercises, sessions and set entries; completed sessions have
calendar links. Food stores meal logs, photos and daily totals. Google/ICS calendar
sync runs in the backend. The optional Telegram bridge uses approved device grants.

The existing AI agent has provider-independent tools, persistent memories, hybrid
keyword/embedding search, skills and an AIAction approval queue. MCP reuses these
records and services. Search now includes memories and can restrict source types
before ranking and embedding. Existing configured embedding providers are reused;
without an available embedding provider, search falls back to keyword matching.
Only bounded, relevant hits are returned to ChatGPT, never the entire profile.

Tasks, groceries and daily plans did not have dedicated models. They are ordinary
owned Pages tagged with `properties.second_brain_kind` (`task`, `grocery`, or
`daily_plan`), visible in Notes, with readable content and structured properties.
No migration is needed. MCP interprets the properties; editing only the prose in
Notes does not update those properties. Plans remain Notes plans, not new calendar
events. Approval checks existing recurring calendar occurrences, other saved plans
and proposed activity overlaps in Europe/Stockholm.

## Tools and scopes

| Group | Tools | Scope |
| --- | --- | --- |
| Memory reads | `search_memories`, `get_memory`, `get_related_memories`, `get_personal_context` | `brain:read` |
| Memory proposals | `create_memory`, `update_memory` | `brain:write` |
| Planning reads | `get_daily_plan`, `get_upcoming_tasks`, `get_weekly_overview` | `brain:read` |
| Planning proposals | `create_task`, `update_task`, `complete_task`, `create_daily_plan` | `brain:write` |
| Shopping reads | `get_grocery_list`, `generate_grocery_suggestions` | `brain:read` |
| Shopping proposals | `add_grocery_item`, `update_grocery_item`, `remove_grocery_item` | `brain:write` |
| Fitness reads | `get_workout_history`, `get_workout_session`, `get_workout_plan`, `get_exercise_progress`, `list_exercises` | `fitness:read` |
| Fitness proposals | `log_workout_session`, `update_workout_session` | `fitness:write` |
| Notes reads | `search_notes`, `get_note` | `brain:read` |
| Notes proposals | `create_note`, `update_note`, `append_to_note`, `replace_note_content`, `trash_note`, `restore_note` | `brain:write` |
| Notes/link reads | `list_trashed_notes`, `get_links` | `brain:read` (meal/workout links need `fitness:read`) |
| Link proposals | `create_link`, `delete_link` | `brain:write` (meal/workout links need `fitness:write`) |
| Diary | `get_diary_day`, `get_diary_patterns`, `save_diary_entry` | `fitness:read` / `fitness:write` |
| Life goals | `get_life_goals`, `create_life_goal`, `update_life_goal`, `delete_life_goal` | `fitness:read` / `fitness:write` |
| Fitness management reads | `get_fitness_goals`, `get_body_metrics` | `fitness:read` |
| Fitness management proposals | `create/update/delete_exercise`, `create/update/delete_fitness_goal`, `log/update/delete_body_metric`, `add/update/delete_workout_set`, `delete_workout_session` | `fitness:write` |
| Calendar setup proposals | `create_calendar`, `update_calendar`, `delete_calendar`, `share_calendar`, `update_calendar_share`, `unshare_calendar` | `brain:write` |
| Calendar reads | `list_calendars`, `get_calendar_events` | `brain:read` |
| Calendar proposals | `create_calendar_event`, `update_calendar_event`, `delete_calendar_event` | `brain:write` |
| Food reads | `get_meal_logs`, `get_food_summary` | `fitness:read` |
| Food proposals | `log_meal`, `update_meal_log`, `delete_meal_log`, `set_daily_food_extras` | `fitness:write` |
| Wardrobe reads | `list_garments`, `list_outfits`, `get_outfit_schedule` | `brain:read` |
| Wardrobe proposals | `create_garment`, `update_garment`, `delete_garment`, `create_outfit`, `update_outfit`, `delete_outfit`, `schedule_outfit`, `unschedule_outfit` | `brain:write` |
| Proposal tracking | `get_action_status` | `brain:read`; fitness and food proposals also require `fitness:read` |

Calendar, food and wardrobe proposals are applied by calling the app's own route
handlers after approval, so sharing permissions, linked records, outfit links and live
calendar updates behave exactly as in the UI. Food is health data and uses the fitness
scopes. `create_calendar_event` and `update_calendar_event` accept `icon` (one emoji) and
`color_override` (`#RRGGBB`); `null` on update removes the emoji or restores the
calendar color. `create_calendar_event` also accepts `workout_type`/`meal_type` to plan a linked
workout or meal; that requires `fitness:write`. Garment photos must be added in the
app. Delete, trash, unshare and whole-note replacement proposals are flagged high risk.

Diary entries are notes, so `replace_note_content`, `trash_note` and `restore_note` also take an
entry id from `get_diary_day` (`brain:write`). Life goals share the diary's scopes and are separate
from fitness goals.

Every MCP datetime must carry an explicit UTC offset, including inside app models.
Approval marks the action executed in the same transaction as the change, so a change
can never be applied while its proposal stays pending (and approved again).

Deliberately not exposed: permanent note deletion, note/page sharing, settings,
integrations, admin, file uploads and AI photo analysis. Use the app for those.

Tool schemas and annotations come from the official SDK and Pydantic. Every tool
advertises its OAuth scope. Read/write/destructive annotations match its behavior;
search tools are externally connected because the configured embedding service
may be outside the VPS. No arbitrary URL fetch, admin, credential, sharing, dynamic
tool creation or generic API proxy is exposed.

Date ranges use inclusive `start`/`end` dates and are limited to 366 days. Timestamp
inputs require an explicit UTC offset. Grocery quantities have `amount` and `unit`,
for example `{"amount": 2, "unit": "L"}`. Repeated case-insensitive names merge only
when units match. A different unit requires an explicit update. Removing an item
moves its Page to Notes trash, where it can be restored.

Exercise arguments use IDs from `list_exercises`. Sets accept `set_number`, `reps`,
`weight`, `distance_km`, and `duration_min`. Logging validates all exercise ownership
before atomically creating the session, sets, and existing fitness calendar link.

## Human approval

ChatGPT asks you to confirm every tool marked as a write (`readOnlyHint=false`) before
calling it. That confirmation is the approval for ordinary writes (create, update,
log, schedule): they apply immediately and return `status=applied`, `action_id` and
the result under `structuredContent.data`. Each one is also logged in a single
Assistant conversation titled `ChatGPT activity`.

Destructive writes (the `DESTRUCTIVE` set in `app/modules/mcp/schemas.py`: deletes,
trash, unshare, `remove_grocery_item`, `replace_note_content`) still only create a
proposal with `status=pending_confirmation`, `action_id` and `conversation_id`:

1. Open Second Brain's Assistant.
2. Select the conversation titled `ChatGPT: <tool_name>`.
3. Inspect the preview and approve or reject it.
4. Ask ChatGPT to call `get_action_status` with the returned `action_id`.

There is deliberately no MCP approval tool, so the model cannot approve its own
destructive proposals. A failed approval leaves the proposal pending. Existing
application undo is not implemented for MCP writes.
Approval does not run a local AI provider or require a provider API key.

## Note formatting

`replace_note_content` accepts plain text or the editor's JSON document, so ChatGPT
can turn notes into native checklists:
`{"type":"doc","content":[{"type":"taskList","content":[{"type":"taskItem","attrs":{"checked":false},"content":[{"type":"paragraph","content":[{"type":"text","text":"Buy milk"}]}]}]}]}`.
Allowed nodes: paragraph, text, heading, bulletList, orderedList, listItem, taskList,
taskItem, blockquote, codeBlock, horizontalRule, hardBreak. Marks: bold, italic,
strike, code, underline, link (http(s)/mailto only). Anything else is rejected so a
note can never hold content the editor cannot render.

## Sign-in: Second Brain is its own OAuth server

There is no external identity provider. The official SDK serves an OAuth 2.1
authorization server on the same origin as `/api/mcp`:

| Path | Purpose |
| --- | --- |
| `/.well-known/oauth-protected-resource/api/mcp` | Tells ChatGPT which server issues tokens |
| `/.well-known/oauth-authorization-server` | Endpoints, scopes, PKCE `S256` |
| `/register` | Dynamic client registration (ChatGPT registers itself once) |
| `/authorize` | Browser step; parks the request and opens the consent page |
| `/token` | Code exchange (PKCE checked by the SDK) and refresh-token rotation |
| `/revoke` | Revokes the client's whole grant |

`/authorize` redirects your browser to `FRONTEND_URL/connect?request=…`. You sign in
with your normal Second Brain account (including 2FA) and see the app name, where it
will return you, and one switch per permission. Allow issues a single-use
authorization code for the permissions left on; Deny returns `access_denied`.

Grants live in `mcp_oauth_clients` and `mcp_oauth_tokens` (migration `041`). Only
SHA-256 hashes of request ids, codes and tokens are stored. Lifetimes: consent
request 10 min, code 5 min, access token 1 h, refresh token 30 days, rotated on
every use. **Settings → AI assistant → Connected AI apps** lists each connected app
with its permissions and disconnects it immediately (all of its tokens are deleted).

Registration is open by design (ChatGPT needs it) but grants nothing: every
connection still needs a signed-in user to approve it, and every write still needs
approval in the Assistant. Session cookies are `SameSite=strict`, so another site
cannot approve a consent request in the background.

## Configuration

| Variable | Value |
| --- | --- |
| `MCP_ENABLED` | `true` |
| `MCP_RESOURCE_URL` | `https://<APP_HOST>/api/mcp` (set by `compose.mcp.yaml`) |
| `MCP_ALLOWED_HOSTS` | JSON list of accepted Host headers (set by `compose.mcp.yaml`) |
| `FRONTEND_URL` | `https://<APP_HOST>`, used for the consent page link |
| `TUNNEL_CLIENT_VERSION` | Exact `ghcr.io/openai/tunnel-client` release tag, never `latest` |
| `CONTROL_PLANE_API_KEY` | Tunnel runtime key (Tunnels Read + Use), from your secret store |
| `CONTROL_PLANE_TUNNEL_ID` | The tunnel id created in Platform settings |

`MCP_ISSUER_URL`, `MCP_JWKS_URL` and `MCP_SUBJECT_USERS` are gone; remove them from
`.env` if present. Run migrations (`alembic upgrade head`) before enabling.

## Deploy (manual, owner-approved)

nginx forwards only the OAuth paths above to the API; everything else is unchanged.
`compose.mcp.yaml` adds the MCP settings to `api` and an `mcp-tunnel` service. The
tunnel client uses host networking so it reaches `https://APP_HOST` from the VPN
address Traefik allows; it opens no ports (its health check listens on
`127.0.0.1:18080`) and only dials out to `api.openai.com:443`.

```bash
docker compose -f compose.yaml -f compose.mcp.yaml config --quiet
docker compose -f compose.yaml -f compose.mcp.yaml up -d --build api web mcp-tunnel
docker compose -f compose.yaml -f compose.mcp.yaml logs -f mcp-tunnel
```

Use both files for every later rebuild; the updater script only uses `compose.yaml`.

## Create the tunnel and connect ChatGPT

1. In [Platform tunnel settings](https://platform.openai.com/settings/organization/tunnels),
   create a tunnel, associate it with your ChatGPT workspace (personal accounts use their
   personal Platform organization), and create a runtime key with Tunnels Read + Use.
2. Put the tunnel id, key and pinned client version in `.env` and deploy as above.
3. In ChatGPT open Plugins → **+** → **Add custom MCP server**. Name it Second Brain,
   choose **Tunnel** and select the tunnel. For authentication choose OAuth with
   dynamic client registration (no client id or secret needed).
4. ChatGPT opens your browser on `https://APP_HOST/authorize`; you must be on the VPN.
   Sign in, keep the permissions you want, and press **Allow**.
5. Test a read ("What is on my calendar tomorrow?") and a write ("Remember that I
   study in the morning"), approve the proposal in the Assistant, then ask ChatGPT to
   check its status.

**Not yet verified live:** OpenAI documents that the tunnel forwards OAuth discovery
but does not say outright that `/register` and `/token` travel through it. The
override enables `--forward-request-id=mcp,oauth` for that. If linking fails after
Allow, check `mcp-tunnel` logs and `tunnel-client doctor`, and confirm Traefik sees
the tunnel's requests coming from the VPN subnet.

## Automated validation

`tests/test_mcp_oauth.py` drives the real SDK routes the way ChatGPT does: discovery,
registration, `/authorize`, consent, PKCE code exchange, single-use codes, refresh
rotation, narrowed permissions, denial and disconnect. `tests/test_mcp.py` uses real
tokens from the same provider for every tool. Run everything with `npm run check`.

## Limitations and troubleshooting

- Memory metadata is not stored by the existing model; only `{}` is accepted.
  Related-memory semantics require configured embeddings; otherwise matching is lexical.
- Groceries have no stock inventory/recipe engine. Suggestions return preference
  evidence and shopping-list context with `inventory_available=false`; ChatGPT
  must ask about stock and explicit recipe ingredients rather than inventing them.
- Projects are existing notes; there is no separate project/habit/finance backend
  in this branch. No unrelated models or pretend endpoints were added.
- Tasks are Pages, not a full task-management module; unscheduled tasks are omitted
  from date-range results. Lists and note text are bounded and indicate truncation.
- Workout plans are existing planned sessions; there is no independent program model.
  Session updates share the existing behavior and do not reschedule linked calendar events.
- `401`: the token expired, was rotated or the app was disconnected; reconnect from ChatGPT.
- `insufficient_scope`: the permission was switched off at consent; reconnect and allow it.
- `421`/Origin errors: allow the exact private request Host/Origin; do not disable Host protection.
- `not_found`: check the ID and ownership; foreign records intentionally look missing.
- `conflict` on approval: review units, calendar recurrence and activity overlaps.
- `backend_unavailable`: verify API and database health without enabling raw request logging.
- No tools/tunnel unavailable: keep `tunnel-client` running, run `doctor`, check the
  workspace association and Tunnels Use role, and confirm protected-resource discovery
  is reaching FastAPI rather than nginx's SPA fallback.
