# 0287 — ChatGPT can set event emojis and colors

Date: 2026-12-05
Status: accepted (deployed to the VPS on 2026-12-05)

## What changed
`create_calendar_event` and `update_calendar_event` accept `icon` (an emoji, max 32
characters) and `color_override` (`#RRGGBB`). On update, `null` removes the emoji or
returns the event to its calendar's color. `get_calendar_events` now returns both.

## Why
The user wants ChatGPT to color-code and decorate calendar events the same way the
event editor does.

## Files touched
- `apps/api/app/modules/mcp/schemas.py` — `Icon` and `Color` types; fields on
  `EventCreate` and `EventChanges`; both are clearable in `Changes`.
- `apps/api/app/modules/mcp/domain.py` — event reads include `icon` and `color_override`.
- `apps/api/app/modules/mcp/server.py` — tool descriptions explain the two fields.
- `apps/api/tests/test_mcp.py` — set, change, clear and invalid-color test.
- `docs/chatgpt-mcp-integration.md` — documents the fields.

## How the pieces connect
The fields pass straight through `write_event` into the app's own `EventWrite` /
`EventPatch` models (`routes/calendar.py`), which store `CalendarEvent.icon` and
`CalendarEvent.color_override` exactly as the event editor does. Both are ordinary
writes, so they apply after the user confirms in ChatGPT.

## How to modify this later
Limits come from `calendar.HEX` and the `icon` column (`String(32)`); change them there
and in the `Icon`/`Color` aliases together.
