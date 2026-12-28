# 0291 — ChatGPT life goals and diary editing; diary sizes on phones

Date: 2026-12-28
Status: accepted

## What changed
- Four MCP tools: `get_life_goals`, `create_life_goal`, `update_life_goal`, `delete_life_goal`
  (88 tools in total). Deleting waits for approval in the app, like every other delete.
- The server instructions and tool descriptions now say that a diary entry can be rewritten with
  `replace_note_content` and deleted or restored with `trash_note` / `restore_note`.
- The Goals page refreshes when the user comes back to its tab.
- On touch screens the diary's buttons have the same size as in the other modules, with an invisible
  44px touch area. "New entry" is hidden while writing a new entry.

## Why
The user starts from the ChatGPT app and wants to keep the diary and life goals from there. The
diary's top bar also looked out of proportion on a real phone: its buttons were stretched to 44px by
a touch-only rule that shrinking a desktop window never triggers.

## Files touched
- `apps/api/app/modules/mcp/{schemas,domain,server}.py` — the tools and descriptions
- `apps/api/tests/test_mcp.py` — both workflows, scopes and approvals
- `apps/web/src/modules/goals/{GoalsView.tsx,goals.css}` — refresh on return; normal button size
- `apps/web/src/modules/diary/{Diary.tsx,diary.css}` — button sizes, touch areas, top bar height
- `docs/chatgpt-mcp-integration.md` — tool table; tools removed in 0288 are no longer listed
- `docs/architecture/{DATABASE,FRONTEND}.md` — `life_goals` and the goals module

## How the pieces connect
The tools call the handlers of `routes/goals.py`, so ownership and validation are the same as in the
app. They use the diary's `fitness:*` scopes, because goals live in the diary and show body data. A
diary entry shares its id with its page, which is why the note tools work on it unchanged.

## How to modify this later
- **New goal field**: add it to `GoalCreate`/`GoalPatch` in `routes/goals.py`; the tools follow.
- **New tool**: schema in `WRITE_INPUTS`, handler in `APP_WRITES`, `@tool` in `server.py`, and the
  count in `test_mcp.py`. Add it to `DESTRUCTIVE` if it deletes and to `HEALTH` if it is private.
- ChatGPT keeps the tool list from when it was connected; refresh the connector after a change.
