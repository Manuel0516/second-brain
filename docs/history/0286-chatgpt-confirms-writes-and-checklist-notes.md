# 0286 — ChatGPT confirms ordinary writes; notes accept checklist JSON

Date: 2026-12-05
Status: accepted (deployed to the VPS on 2026-12-05)

## What changed
- Ordinary MCP writes (create, update, log, schedule) now apply as soon as the user
  confirms them in ChatGPT's own tool prompt. Destructive writes (deletes, trash,
  unshare, grocery removal, whole-note replacement) still wait for approval in the
  Second Brain Assistant.
- Applied writes are recorded as executed `AIAction` rows plus a message in one
  Assistant conversation, `ChatGPT activity`.
- `replace_note_content` accepts the Notes editor's JSON document, including
  `taskList`/`taskItem`, so ChatGPT can create native interactive checklists.

## Why
The user wanted to confirm changes in the ChatGPT chat instead of hunting for them in
the Assistant, and ChatGPT asked to convert notes into real checklists. The user chose
to keep deletes and overwrites behind in-app approval.

## Files touched
- `apps/api/app/modules/mcp/domain.py` — `apply_confirmed` (apply + activity log);
  `replace_note_content` stores JSON documents as given.
- `apps/api/app/modules/mcp/server.py` — `propose` routes non-destructive writes to
  `apply_confirmed`; server instructions and tool descriptions updated.
- `apps/api/app/modules/mcp/schemas.py` — `Mark`, `Node`, `Doc` whitelist models;
  `NoteText.content` is text or `Doc`; `NoteAppend` stays text only.
- `apps/api/tests/test_mcp.py` — tests follow the new flow; new checklist, rejection
  and activity-log tests.
- `docs/chatgpt-mcp-integration.md` — approval and note formatting sections.

## How the pieces connect
ChatGPT shows its confirm prompt for every tool annotated `readOnlyHint=false` →
the tool calls `propose` → `name in s.DESTRUCTIVE` ? `d.proposals` (pending action and
`ChatGPT: <tool>` conversation, approved through `routes/ai.py`) : `d.apply_confirmed`
(`apply_write`, the same code approval uses, then the activity log and commit).
`get_action_status` works for both because both create an `AIAction`.

## How to modify this later
- Move a tool between "confirm in ChatGPT" and "approve in app" by adding or removing
  it from `DESTRUCTIVE` in `schemas.py` (it also sets the tool's destructive hint).
- To allow more note formatting, add the node or mark name to `Node.type` / `Mark.type`
  only if the Notes editor (`BlockEditor.tsx` extensions) renders it.
- ChatGPT lets the user switch off its own confirmations; ordinary writes would then
  apply without a prompt. Deletes are unaffected.
