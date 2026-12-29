# 0293 — Faster calendar and wardrobe

Date: 2026-12-29
Status: accepted — not deployed yet (nginx and API image changes are pending owner approval)

## What changed
Same look, much less waiting. Measured with a mock server at 60 ms and 20 Mbit/s, 8 events a day and
24 synthetic photos of 2.4 MB (their thumbnails are unusually small); API times with four years of events on SQLite:

| | Before | After |
|---|---|---|
| `/api/events` for the week view | about 400 ms | 7–10 ms |
| Next week's events on screen | 270–300 ms | about 60 ms |
| Wardrobe photos, first opening | 18 s, 60 MB | under 0.4 s with test copies; about 1–2 s expected with real ones |
| Wardrobe to calendar while photos load | 5.4 s | 70 ms |
| Script time per step of dragging an event (slow CPU) | about 70 ms | about 1 ms |
| Reloading the calendar | 1.0 s | 0.4 s |

- **API**: past one-off events stay in the database instead of being loaded and thrown away; the
  calendar list takes a fixed number of queries; photo storage no longer blocks other requests; an
  open tab no longer holds a database connection.
- **Photos**: `GET /api/files/{id}/thumbnail` (640 px WebP, made on first use, kept in MinIO). Files
  are now really cached by the browser: a blanket `no-store` was overriding the route's own header.
- **nginx**: gzip for text, a year of caching for hashed assets.
- **Calendar**: a week (or month) either side is loaded early, visited ranges show at once, and a drag
  or sideways scroll redoes only what moved.
- **Saving an event**: the preview turns into the saved event, instead of both showing side by side
  until the editor closed.

## Why
The user found the deployed app slow, above all the calendar, its events, and the wardrobe.

## Files touched
- `apps/api/app/routes/calendar.py` — `/events` filter, `calendar_responses`, socket session
- `apps/api/app/routes/files.py`, `app/storage.py` — thumbnails, threads, cache header
- `apps/api/app/routes/notes.py` — note sockets give their connection back while idle
- `apps/api/app/main.py` — `no-store` is the default, no longer an override
- `apps/api/pyproject.toml`, `uv.lock` — Pillow, approved by the user, to shrink photos
- `infra/nginx/default.conf` — gzip and asset caching
- `apps/web/src/modules/calendar/useCalendarEvents.ts` — new: loading, preloading, visited ranges,
  and `withPreview`, shared by both views
- `apps/web/src/modules/calendar/{TimeGrid,MonthView,EventEditor}.tsx`, `pages/Calendar.tsx` — use it
- `apps/web/src/styles.css` — `--calendar-swipe-x` registered as not inherited
- `apps/web/src/lib/api.ts`, `context/AuthContext.tsx` — `apiCache`, emptied on login and logout
- `apps/web/src/lib/files.ts` — `thumbnailUrl`
- `apps/web/src/modules/wardrobe/{Wardrobe,OutfitAssistant}.tsx`, `modules/food/History.tsx` — thumbnails
- `apps/web/src/App.tsx` — the wardrobe is no longer a lazy page
- tests beside each of these

## How the pieces connect
`useCalendarEvents` asks for more days than are shown and returns only those shown, so selecting,
copying and deleting still concern visible events only. Every answer is also kept in `apiCache`, so a
range seen before paints first and is then refreshed. Any change to events goes through
`refreshCalendar` or `reload`, which empty that list first.

A thumbnail has its own MinIO key next to the photo's. Detailed test images of 3–6 MB became
140–180 KiB in about 150 ms each, once per photo. At most two are made at a time, because
decoding a phone photo takes tens of megabytes. A file never changes under its id, and a new photo
gets a new id, which is what makes a year of caching safe. An image that cannot be shrunk (SVG,
damaged) is served as it is.

## How to modify this later
- **Thumbnail size or format**: change `_THUMBNAIL_SIZE` and also the suffix in `_thumbnail_id`, or
  the copies already stored stay in use. Browsers keep theirs too, so the URL needs to change as well.
- **More days loaded early**: `PRELOAD_DAYS` in `TimeGrid.tsx`, and the 35 in `MonthView.tsx`.
- **Keeping another page's data**: use `apiCache`, but always still make the request, and never store
  it anywhere that outlives logout.
- **nginx**: use `expires`, not `add_header`, inside a location, or the security headers are lost
  there. Do not add `text/event-stream` to `gzip_types`: the assistant's words would arrive in lumps.
- **Making a page lazy**: React shows its "Loading…" for at least 300 ms, so it suits large pages only.
