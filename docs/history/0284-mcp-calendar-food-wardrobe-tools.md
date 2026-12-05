# 0284 — MCP connector covers almost the whole app

Date: 2026-12-05
Status: accepted

## What changed
The ChatGPT/Claude MCP connector at `/api/mcp` grew from 29 to 88 tools:
- Calendar: `list_calendars`, `get_calendar_events`; proposals to create, edit
  (series or one occurrence) and delete events; `create_calendar_event` can plan a
  linked workout or meal (`workout_type` / `meal_type`, needs `fitness:write`).
- Calendar setup: create, update and delete calendars; share, change role, unshare.
- Food: meal logs, daily summary; log, edit and delete meals; daily extras.
- Wardrobe: garments, outfits, outfit schedule, with full create/update/delete and
  schedule/unschedule.
- Notes: rename, move, set properties, append, replace content, trash, restore, list
  trash; links (read, create, delete); database properties and views.
- Fitness: exercises, goals, body metrics, single sets, deleting workouts.

Approval fix: for MCP actions, `routes/ai.py confirm` marks the action executed before
running it, so the route handler's own commit records the change and the approval
together. A failure before that commit rolls both back, leaving the proposal pending.

All MCP inputs now reject naive datetimes, including inside reused app models.

## Why
The user wants ChatGPT and Claude to be able to do almost anything in Second Brain,
and asked to remove the earlier half-applied-approval risk and the missing health links
on events.

## Files touched
- `apps/api/app/modules/mcp/schemas.py` — new input models. Most wrap the app's own
  route models (`fitness.ExercisePatch`, `databases.ViewCreate`, …) in an
  `extra=forbid` envelope; `AppChanges` requires at least one change; the `Input` base
  rejects naive datetimes recursively. `DESTRUCTIVE` and `HEALTH` name sets.
- `apps/api/app/modules/mcp/domain.py` — `APP_WRITES` maps each tool name to the route
  handler that applies it; `is_health()` decides fitness-scope and status visibility
  (health tool names, event `workout_type`/`meal_type`, links to meals/workouts).
- `apps/api/app/modules/mcp/server.py` — the tool definitions; `propose()` enforces
  `fitness:write` for health proposals; `get_links` hides meal/workout links without
  `fitness:read`.
- `apps/api/app/routes/ai.py` — MCP approvals set `status="executed"` before executing.
- `apps/api/tests/test_mcp.py` — one end-to-end test per area, plus replay/pending,
  naive datetime, health-scope and foreign-calendar checks.
- `docs/chatgpt-mcp-integration.md` — tool table, behaviour and what is not exposed.

## How the pieces connect
MCP tool → `propose()` (scope + health check) → `domain.proposals()` validates with
`WRITE_INPUTS[name]` and stores a pending `AIAction`. The user approves in the
Assistant → `routes/ai.py confirm` marks it executed → `execute_approved` →
`apply_write`, which dispatches through `APP_WRITES` to the route handlers in
`routes/{calendar,food,wardrobe,notes,databases,fitness}.py`. Those enforce
ownership/sharing, keep linked records consistent, push live updates and commit. Reads
call the same handlers directly with the token's mapped user.

## How to modify this later
- New write tool: input model + `WRITE_INPUTS` entry (`schemas.py`), `APP_WRITES` entry
  (`domain.py`), `@tool` (`server.py`). Add the name to `DESTRUCTIVE` if it removes or
  overwrites data and to `HEALTH` if it touches fitness/food. Bump the two tool counts
  in `test_mcp.py`.
- Route handler signatures are called positionally; if one changes, mypy flags the
  matching `APP_WRITES` lambda.
- Not exposed on purpose: permanent note deletion, page sharing, settings,
  integrations, admin, uploads, AI photo analysis.
