# 0282 — Calendar event right-click menu

Date: 2026-12-02
Status: accepted

## What changed

Right-clicking an event (week/day timed events, all-day row, month view) opens a quick
actions menu at the cursor: **Open**, **Duplicate** (single copy at the same time and
calendar), **Copy** (week/day only — fills the ⌘V clipboard), and **Delete** ("Delete this
occurrence" for recurring events) behind a confirm dialog. Delete is disabled for
read-only (ICS / view-only) calendars; Duplicate from those lands in the user's
Personal (or first writable) calendar, same as paste.

## Why

User request: quick actions such as delete and duplicate from a right-click.

## Files touched

- `apps/web/src/modules/calendar/eventActions.ts` — new: `canEditEvent`, `copyEvents`,
  `deleteEvents`; the API calls TimeGrid's ⌘V paste and Delete key used inline.
- `apps/web/src/modules/calendar/EventContextMenu.tsx` (+ test) — new menu component.
- `apps/web/src/modules/calendar/TimeGrid.tsx` — paste/delete now call the helpers;
  `onContextMenu` on timed + all-day events; renders the menu.
- `apps/web/src/modules/calendar/MonthView.tsx` — `onContextMenu` on month events,
  local reload counter + error line.
- `apps/web/src/styles.css` — `.event-menu*` (reuses `.popover`, `.dropdown-list`,
  `.dropdown-option`).

## How the pieces connect

Each view owns a `menu` state `{event, x, y}` and renders one `EventContextMenu`. The
menu portals a zero-size fixed anchor to `<body>` at the cursor (the views sit inside a
transformed `.enter` container, which would otherwise offset `position: fixed`) and
hands it to the shared `Popover`, which handles flipping, clamping, Escape and
outside-click. Actions call `eventActions.ts`, then `onChanged` reloads the view.
Touch long-press is ignored so it stays reserved for dragging.

## How to modify this later

- Add an action: add a `menuitem` button in `EventContextMenu.tsx`; put any API call in
  `eventActions.ts` so keyboard shortcuts can share it.
- Change what Duplicate does (e.g. next day): change the `targetStart` passed to
  `copyEvents` in the menu.
