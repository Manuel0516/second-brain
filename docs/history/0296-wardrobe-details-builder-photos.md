# 0296 — Wardrobe: garment popup, faster outfit builder, outfit photos, sidebar icons

Date: 2027-01-02
Status: accepted — not deployed yet (needs migration 046)

## What changed
- **Garment details**: tapping a garment, in Clothes, in an outfit or in an AI suggestion, opens a
  popup with its photo, category, brand, size, color and notes. Edit turns the same popup into the
  form, without leaving the tab; "Add garment" uses it too. A refused delete says why in the popup.
- **Outfit builder**: category filters, a search where every word must match ("blue shirt"), photo
  tiles that toggle with one tap, and a row of chosen pieces that can be removed from there.
- **Outfit photo**: an outfit can have one optional photo of the whole look.
- **Preview**: an outfit card shows that photo with its pieces below. Without one, it shows the
  pieces large, in the order of the category list (tops, bottoms, … shoes, accessories).
- **Sidebar**: every view and category has its own icon, a garment outline with a soft fill,
  cyan when selected. Categories the user creates get one from their name (23 kinds, English and
  Spanish), or a badge with their first letter.
- **Filters on phones**: one row to swipe, with a fade at the edge instead of a scroll bar.
- Escape in an open dropdown closes only its list, not the dialog around it.
- Two fixes to tests that arrived with the MCP photo upload: a missing async marker, and a patch
  target mypy rejected; `BlockEditor.tsx` reformatted. `npm run check` failed without these.

## Why
User request: building an outfit from a long list of names took too long, and garments and outfits
could not be looked at properly. The user also asked for editing inside the popup and for a sidebar
that is more than names.

## Files touched
- `apps/api/alembic/versions/046_outfit_photo.py`, `app/models.py` — `wardrobe_outfits.photo_file_id`
- `apps/api/app/routes/wardrobe.py` — outfits accept and return the photo; `validate_photo` covers both
- `apps/api/tests/test_wardrobe.py`, `tests/test_mcp.py` — ownership, removal, and an MCP rename that
  keeps the photo; the two test fixes
- `apps/web/src/modules/wardrobe/GarmentDialog.tsx` — new: the popup, its details, and its form,
  which moved out of `Wardrobe.tsx`
- `apps/web/src/modules/wardrobe/NavIcon.tsx`, `navIcons.ts` — new: the sidebar icons, and which
  category name gets which
- `apps/web/src/modules/wardrobe/OutfitBuilder.tsx` — new: the outfit form, moved out of `Wardrobe.tsx`
- `apps/web/src/modules/wardrobe/OutfitPreview.tsx` — new: photo or pieces
- `apps/web/src/modules/wardrobe/photos.tsx` — new: `GarmentPhoto` and `PhotoField`, shared by the above
- `apps/web/src/modules/wardrobe/garments.ts` — new: search and category order
- `apps/web/src/modules/wardrobe/{Wardrobe,OutfitAssistant}.tsx`, `api.ts`, `wardrobe.css` — use them
- `apps/web/src/modules/wardrobe/*.test.tsx` — popup, builder, order and photo
- `apps/web/src/components/Dropdown.tsx` — Escape stops at the list
- `apps/web/src/modules/notes/editor/BlockEditor.tsx` — formatting only
- `docs/architecture/DATABASE.md` — the new column

## How the pieces connect
`Wardrobe.tsx` holds the data, the open popup, and a draft and new photo for each of garment and
outfit, kept apart so editing a garment does not disturb an outfit being built. It sorts the garments once with
`inCategoryOrder` and passes that list on, so the builder, the cards and the AI suggestions share one
order by filtering it. The order garments were picked in is not stored.

A new photo is uploaded only on save, by `withPhoto`, for garments and outfits alike. Its id goes
into the draft first, so retrying a failed save does not upload it again. The API only accepts the
user's own images. Deleting the file clears the column; replacing a photo keeps the old file.

`PUT /api/wardrobe/outfits/{id}` replaces the whole outfit: leaving `photo_file_id` out removes the
photo. MCP starts from the stored outfit, so its edits keep it.

## How to modify this later
- **Another order**: change `inCategoryOrder`. An order per outfit would need a position column on
  `wardrobe_outfit_garments`.
- **A sidebar icon for another kind of category**: add a `shape` and optional `lines` (24×24) to
  `ICONS` in `navIcons.ts`, its words to `WORDS`, and a name to `navIcons.test.ts`. Order matters:
  the first match wins.
- **A confirmation over the popup**: pass `paused`, or both dialogs answer the keyboard.
- **More details in the popup**: add a row to `details` in `GarmentDialog.tsx`; empty ones are hidden.
- **Layout of the pieces**: `.wardrobe-outfit-pieces` in `wardrobe.css`, by `data-count`.
- **Search another field**: add it in `matchesSearch`; Clothes and the builder both use it.
- **The picker's height**: `.wardrobe-pick-grid`. It scrolls by itself so Save stays close.
