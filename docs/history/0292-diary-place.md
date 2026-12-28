# 0292 — Diary: where you were

Date: 2026-12-29
Status: accepted

## What changed
The Wardrobe city stays the default. A small pin button beside the weather sets another town for a
day spent elsewhere; ChatGPT and the assistant can set it too. The weather then comes from there instead of the usual city, and names the town found.

Also fixed: `/diary/new` opened by its address rebuilt the page when the entry was first saved, which
lost the caret and any message.

## Why
The user was in Visby while the diary recorded the weather in Lund. Weather is also a factor in the
patterns, so the wrong town made those wrong too.

## Files touched
- `apps/api/app/models.py`, `alembic/versions/045_diary_place.py` — `diary_entries.place`
- `apps/api/app/routes/diary.py` — `place` on entries and days; weather per place; unknown places refused
- `apps/api/app/modules/ai/tools.py`, `modules/mcp/server.py` — `place` in `save_diary_entry`, with undo
- `apps/web/src/modules/diary/{EntryView.tsx,api.ts,diary.css}` — the button, its field, and the town in the weather line
- `apps/web/src/modules/diary/Diary.tsx` — a draft opened by its address gets a draft key
- `apps/api/tests/test_diary.py`, `apps/web/src/modules/diary/Diary.test.tsx` — tests

## How the pieces connect
The place belongs to the day, but days have no row of their own, so it is written to every entry of
that day and a new entry copies it. Changing it clears the stored weather, and the next read of the
day fetches it for the new town (`recent_weather`, cached per place for an hour). `_keep_weather`
stores it once the day is over, so the patterns use the right town without knowing about places.

## How to modify this later
- **Older days**: the forecast service only reaches back 92 days (`WEATHER_HISTORY_DAYS`). Changing
  the place of an older day leaves it without weather; Open-Meteo's archive service would be needed.
- **Choosing between towns of the same name**: `locate` takes the first match. The country can be
  added to the text ("Visby, Denmark"); a list to pick from would need more results from it.
