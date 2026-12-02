# 0283 — Shared module topbar; wardrobe header and inputs unified

Date: 2026-12-02
Status: accepted

## What changed

- **One topbar for Food, Fitness and Wardrobe.** `food-topbar*` and `fit-topbar*` were
  the same CSS copied twice; both are now `.module-topbar*` / `.module-tabs` in
  `styles.css` (desktop row, ≤1024px centered, ≤720px stacked). Wardrobe's custom
  grid header was replaced with it: sidebar toggle, "Wardrobe" title, a mono
  "N pieces · N outfits" subtitle, the Segmented tabs, and a primary action
  ("Add garment" / "New outfit", or "Open calendar" on Schedule).
- **Dropdown pickers match inputs.** `.dropdown-trigger` background moved from
  `--bg-elevated` to `--bg-base` like every canonical input (the event editor keeps
  elevated via `.event-editor .dropdown-trigger`). On touch screens every canonical
  control and dropdown is 44px tall with 16px text.
- **Wardrobe AI prompt** is now a plain row: canonical text input, canonical date
  input, `.btn.primary` "Suggest" (full-width under 560px). The mono mini date field
  and custom prompt-bar border are gone.
- **Schedule tab** sits in one 720px column (form, weather prompt, planned list).
- **Compact buttons.** "Suggest" stays beside its input (beside the date on phones)
  instead of a full-width bar; the schedule form puts Outfit/Date/Calendar and
  "Add to calendar" on one row on desktop (Outfit full width, Date+Calendar paired,
  small right-aligned button on phones). Wardrobe action buttons keep a compact look on
  touch screens with an invisible 44px hit area (`::before`) instead of 44px boxes.

## Why

User feedback: the wardrobe header didn't match Fitness/Food, and wardrobe inputs (date
vs pickers vs prompt) had different sizes.

## Files touched

- `apps/web/src/styles.css` — `.module-topbar*`, `.module-tabs`, dropdown background,
  touch heights.
- `apps/web/src/modules/food/{Food.tsx,food.css}`, `apps/web/src/modules/fitness/{Fitness.tsx,fitness.css}`
  — class renames; duplicated topbar CSS deleted (`.fit-topbar-secondary-btn` stays).
- `apps/web/src/modules/wardrobe/{Wardrobe.tsx,OutfitAssistant.tsx,wardrobe.css}` —
  header, prompt row, schedule column; old topbar/prompt CSS deleted.

## How the pieces connect

Each module page renders `.module-topbar > .module-topbar-row` with three children:
`.module-topbar-nav` (toggle, title, optional week nav), `.module-tabs`, and
`.module-topbar-actions`. Layout and responsive behaviour live only in `styles.css`.

## How to modify this later

- New module page: copy the three-child structure from `Wardrobe.tsx`'s header.
- Change topbar spacing/breakpoints once in the `.module-topbar` block.
- Inputs: never give a picker or input its own background/height — the canonical
  block and `.dropdown-trigger` decide that.
