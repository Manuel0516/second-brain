# 0279 — Quieter wardrobe UI

Date: 2026-12-02
Status: accepted

## What changed

The wardrobe page was stripped back to match the calendar/settings look:

- Topbar reuses `.cal-topbar`, `.cal-toolbar-button` and the round `+` from
  `.cal-new-event-button` (aria-label "Add garment" / "New outfit") instead of a text button.
- Removed all descriptive subtitles, the per-view heading + count line, and the long
  empty-state copy. Empty states are one muted line.
- Clothes are photo-first tiles (name + one mono meta line). Clicking a tile opens the
  editor; Edit/Delete buttons on each card are gone — Delete now lives in the editor.
- Outfits are a thumbnail strip + name + "N pieces", with quiet Edit / Schedule actions.
  Delete moved into the outfit editor. The garment picker is a grid of selectable chips
  with thumbnails instead of a checkbox list.
- Schedule: the form card has no heading/paragraph; planned outfits are plain sidebar-style
  rows (date · title link · × remove). The "Calendar" link was dropped.
- AI assistant (`OutfitAssistant`) is a single prompt bar (sparkle icon, occasion input,
  optional date, "Suggest" button). Weather + day events collapse into one mono context
  line (Open-Meteo attribution kept). Suggestions reuse the outfit card look.
- Sidebar labels shortened: "Outfits", "Schedule", "Archived" (separated by a divider).
- `wardrobe.css` rewritten from scratch (~650 lines of layered overrides → one pass).

## Why

User feedback: the wardrobe had too much text and felt "ChatGPT-like"; it should be as
simple and uniform as the rest of the app.

## Files touched

- `apps/web/src/modules/wardrobe/Wardrobe.tsx` — page render rewritten (data/state logic
  unchanged); delete actions moved into editors; confirm-delete closes the open editor.
- `apps/web/src/modules/wardrobe/OutfitAssistant.tsx` — render rewritten as a prompt bar;
  no longer imports `Link`/`Field`.
- `apps/web/src/modules/wardrobe/wardrobe.css` — rewritten; still contains the
  `.wardrobe-settings*` rules used by `WardrobeSettings.tsx`.
- `apps/web/src/modules/wardrobe/Wardrobe.test.tsx`, `OutfitAssistant.test.tsx` — updated
  to the new accessible names ("Add garment", "Name", "Suggest", plain empty text).

## How the pieces connect

`Wardrobe` owns all data loading and drafts; `OutfitAssistant` is rendered on the Outfits
tab (mode `outfits`, own date input) and inside Schedule (mode `weather`, `embedded`, uses
the schedule date). Both share `.wardrobe-outfit` / `.wardrobe-outfit-strip` for result
cards. Global button/card/field styling comes from `styles.css` (`.cal-card`,
`.cal-card-head`, `.cal-card-close`, `.cal-field`, `.cal-topbar`).

## How to modify this later

- Tile content: `.wardrobe-tile` block in `Wardrobe.tsx`; meta shows brand · color, falling
  back to category.
- Action-button look for the page and settings is the "Action buttons" section at the
  bottom of `wardrobe.css` — change it there, not per component.
- Keep new copy to labels only; the goal of this pass was no explanatory paragraphs.
