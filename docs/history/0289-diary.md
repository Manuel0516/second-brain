# 0289 — Diary

Date: 2026-12-28
Status: accepted

## What changed
A new Diary section:
- **Entries** exist only when the user makes them, any number per day: mood, energy, focus and
  stress with one tap each, hours slept, and text in the Notes editor.
- **Outfit of the day**, chosen on the entry and written to the wardrobe's schedule.
- **What happened**: events, training, food and weather, read from what is already there.
- **Sidebar** by day and month: a small calendar with dots and months with counts, not a list.
- **Writing first**: the text is at the top, and **Dictate** turns speech into text with the browser's
  own recognizer, without the assistant.
- **Reflect with AI** (optional): opens the assistant for a short check-in that saves the entry. The same
  three tools (`get_diary_day`, `get_diary_patterns`, `save_diary_entry`) exist for ChatGPT.
- **Patterns**: from 21 rated days, associations that stand out from chance, including outfits
  and garments.

Also fixed: a browser that had just disconnected made every later save to that note answer with an
error, although the change was stored. Broadcasts now skip and forget closed connections.

## Why
The user wants to study their own life over a long time, and recording it must take almost no
effort. So the diary asks only for what no other module can know.

## Files touched
- `apps/api/app/models.py`, `alembic/versions/043_diary_entries.py` — the `diary_entries` table
- `apps/api/app/routes/diary.py` — entries, day, outfit and patterns endpoints; observations; weather
- `apps/api/app/modules/patterns.py` — the statistics, as pure functions
- `apps/api/app/routes/wardrobe_ai.py` — `locate` extracted so the diary can use it
- `apps/api/app/routes/notes.py` — diary pages stay out of the page tree; a copy of one is a normal note
- `apps/api/app/collaboration.py` — closed connections no longer fail a save
- `apps/api/app/modules/ai/{tools,memory,prompts}.py` — tools with undo, and the check-in skill
- `apps/api/app/modules/mcp/{schemas,domain,server}.py` — the same tools for ChatGPT
- `apps/web/src/modules/diary/` — shell, sidebar, entry list, entry, patterns, API and styles
- `apps/web/src/lib/assistant.ts`, `modules/assistant/` — opening the assistant with a prompt
- `apps/web/src/components/{AppRail,Segmented}.tsx` — rail item; "nothing chosen yet"
- `apps/web/src/components/DictateButton.tsx` — dictation; `BlockEditor` got `insertText`, `placeholder`
  and `startFocused` for it
- `infra/nginx/default.conf` — the site may ask for the microphone (`microphone=(self)`)
- `apps/web/src/App.tsx`, `modules/notes/{Notes,PageView,types}` — route and redirect to the entry
- `apps/api/tests/test_diary.py`, `apps/web/src/modules/diary/Diary.test.tsx` — tests

## How the pieces connect
A diary entry is a `Page` of type `diary` plus a `diary_entries` row with the same id. The page is
the entry's existence: trash and restore need no diary code. `observe()` computes the rest of a day
from the other modules' tables, for one day or a whole range, so the entry, the assistant and the
patterns always see the same numbers.

"New entry" opens `/diary/new` with a draft key in the router state. The first input creates the
entry and replaces the URL; the key stays, so the editor is not remounted and the caret is kept.

`get_patterns` turns ratings and observations into date series and hands them to
`find_patterns`, which knows nothing about the database.

The assistant panel lives outside the routes, so `lib/assistant.ts` uses window events: one opens
it with a prompt, the other tells the open page to reload after a turn.

## How to modify this later
- **New factor**: add it to `FACTORS` in `patterns.py`, with its wording and days of delay, and
  fill its series in `get_patterns`. Leave unknown days out; never fill in zero.
- **New rating**: column + migration, `RATINGS`, `EntryPatch` and `EntrySummary` in `diary.py`, `OUTCOMES` in
  `patterns.py`, the tool in `ai/tools.py` (also its undo), and `RATINGS`/`SCALE` in the web app.
- **Stricter or looser patterns**: `MIN_DAYS`, `MIN_RHO`, `MIN_WORN_DAYS`, `FALSE_DISCOVERY_RATE`. The noise test
  in `test_diary.py` must keep passing.
- **Dictation language** is the browser's (`navigator.language`) in `DictateButton.tsx`.
- **Touch sizes**: buttons look the same as in other modules; `::after` in `diary.css` extends the
  area that reacts to 44px. Do not enlarge the buttons themselves, it only shows on real phones.
- **Check-in style**: the `diary-check-in` skill is copied to each user once. Later changes to the
  starter text only reach new users; existing ones edit it in the assistant's settings.
- **Weather** reaches back 92 days; older days without stored weather stay without it.
