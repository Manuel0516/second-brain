# 0288 — Smooth Notes writing, quick search, database pages removed

Date: 2026-12-28
Status: accepted

## What changed

- **Saving**: every page edit goes through one queue per page. Title, icon, cover and
  document edits merge, never overlap, retry when offline, and survive leaving the page.
- **Title**: borderless, wraps, takes the caret on new pages. Enter and arrow keys move
  between title and body.
- **Icon**: "Add icon" / "Add cover" buttons above the title; a searchable picker with every
  emoji, favourites and recents. The calendar event editor uses the same picker.
- **Editor**: `/` and `[[` menus follow the caret, flip above it near the bottom and close on
  blur; "+" types a real `/`; toolbar buttons show the current formatting.
- **Search**: Ctrl/⌘ K searches notes and events; the front page shows recent notes. Event
  mentions and results opened from Notes now open the event in the calendar.
- **Loading**: the page list no longer includes documents; each loads when opened.
- **Topbar**: long titles end before the "+" button.
- **Removed**: the Database page type, its views, API routes and seven MCP tools.

## Why

User request: Notes did not feel smooth enough for daily use, and database pages were never
used. Root causes found:

- The server trims titles, and its response was written back into the focused input: a pause
  after a space deleted the space, and clearing a title refilled it with "Untitled".
- Title and icon shared one timer, so one could cancel the other's save.
- Tiptap reports `update` on mount and from `setEditable`, so opening a note rewrote it.
- `/api/pages` returned every document and ran several queries per page.

## Files touched

- `apps/web/src/modules/notes/pageSaver.ts` — new; the save queue.
- `apps/web/src/modules/notes/usePages.ts` — new; page state for Notes and the calendar pane.
- `apps/web/src/modules/notes/PageTitle.tsx` — new; the title field.
- `apps/web/src/modules/notes/QuickSearch.tsx`, `PageGlyph.tsx` — new; search dialog, icons.
- `apps/web/src/modules/notes/PageView.tsx`, `Notes.tsx`, `NotesPagePane.tsx`, `Sidebar.tsx`,
  `Backlinks.tsx`, `CreatePageMenu.tsx`, `NoteCollaboration.ts`, `api.ts`, `types.ts`,
  `notes.css` — rebuilt on the above; database code removed.
- `apps/web/src/modules/notes/editor/BlockEditor.tsx` — saving, menus, keyboard, toolbar.
- `apps/web/src/modules/notes/database/` — deleted.
- `apps/web/src/components/EmojiPicker.tsx`, `emojiData.json`, `styles.css` — new picker.
- `apps/web/src/components/FolderPicker.tsx` — uses the light page list.
- `apps/web/src/pages/Calendar.tsx` — opens the event passed in route state.
- `apps/api/app/routes/notes.py` — `?content=false`, batched sharing lookups, ranked search
  with snippets, `X-Client-Id`, and `duplicate` moved here from `databases.py` (deleted).
- `apps/api/app/modules/mcp/{server,domain,schemas}.py` — database tools removed.
- `apps/api/alembic/versions/042_retire_database_pages.py` — database pages become folders.

## How the pieces connect

`PageView` calls `patchPage` (`usePages`), which updates the screen at once and queues the
change in `pageSaver`. Its response is merged back without touching the loaded document or
unsaved fields. `BlockEditor` keeps keystrokes for up to 1.2 s (5 s while typing nonstop),
flushing on blur, unmount and page hide. Live updates arrive through `NoteCollaboration`; a
tab skips its own via `origin`, and unsaved local edits win over remote ones.

`Page.content === null` means "not loaded". The editor is only mounted with a document, so an
unloaded note can never be saved as empty.

## How to modify this later

- **Save timing**: `TITLE_SAVE_DELAY` (`PageView`), `debounceMs` and `MAX_UNSAVED_MS`
  (`BlockEditor`), `RETRY_MAX_MS` (`pageSaver`). Never call `notesApi.patch` directly.
- **Callbacks passed to `PageView` must stay stable**, or typing a title re-renders the editor.
- **Emoji data** is `emoji keywords…` separated by `|`, grouped by section, converted from the
  emoji list shipped with Omarchy. It is loaded on first use.
- **Database tables**: `database_properties` and `database_views` still exist, unused. To drop
  them, add a migration and delete both models and their deletes in `_purge_pages`.
- **Diary**: built in 0289 on normal pages, reusing the editor and `pageSaver`.
