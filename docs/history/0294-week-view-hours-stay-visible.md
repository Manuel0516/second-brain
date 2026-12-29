# 0294 — Week view hours stay visible

Date: 2026-12-29
Status: accepted — not deployed yet

## What changed
The hour labels on the left of the day and week views no longer disappear.
There were two causes:

- **Scroll offset missed in WebKit (regression from 0293).** The time column is
  pinned by moving it opposite to the grid. 0293 made that offset a
  non-inherited CSS property which the column took with `inherit`; WebKit does
  not pass on later changes to such a value, so the column kept an old offset
  and slid out of view until something else restyled it. The offset is now
  written directly to the two grids and their two time columns.
- **Events covering the hours (older bug, every browser).** The hidden buffer
  day rests right behind the time column. Each overlapping event gets a higher
  `z-index`, so from the fourth overlap on that day its events were drawn over
  the hours. The time column now sits above every event.

## Why
User report: the times on the left of the week view disappear and reappear at
random.

## Files touched
- `apps/web/src/modules/calendar/TimeGrid.tsx` — new `setSwipeOffset`, the only
  place that writes `--calendar-swipe-x`
- `apps/web/src/styles.css` — dropped the explicit `inherit` rule and the
  scroller's default; time column `z-index` 5 → 1000
- `apps/web/src/modules/calendar/TimeGrid.interaction.test.tsx` — the scroll
  tests now require the grids and time columns to hold the same offset

## How the pieces connect
`applyOffset`, `cancelDrag`, the mount effect and the resize handler all call
`setSwipeOffset`. The grid moves by the offset and its first child by the
opposite amount, so both must always hold the same value. The property stays
registered as not inherited, which keeps the 0293 gain: a scroll frame restyles
four elements instead of every hour and event.

## How to modify this later
- Write the offset only through `setSwipeOffset`. An element that newly depends
  on it must be added to that function's selector, not given `inherit`.
- The `z-index` is contained by the grid's own stacking context (it has a
  transform), so it does not compete with menus or dialogs.
- Test sideways scrolling in WebKit as well as Chromium; the regression did not
  show in Chromium or Firefox.
