# 0281 — App-wide UI unification (no visual redesign)

Date: 2026-12-02
Status: accepted

## What changed

- **Notes three-dot button** now renders the calendar's `.calendar-menu-dots` span instead
  of a `⋯` text glyph — computed styles are identical to the calendar sidebar's.
- **Inline styles → CSS.** 205 inline `style={{…}}` objects that carried colors, fonts,
  borders or backgrounds were moved into classes; 19 remain, all genuinely dynamic
  (calendar/event colors, progress widths, drag positions). Static declarations were
  copied verbatim, so pages look the same.
- **Shared primitives** in `styles.css` ("Shared primitives" block): `.app-page`
  (rail→sidebar→canvas wrapper), `.page-title`, `.page-subtitle`, `.field-label`,
  `.muted`, `.form-error`, `.form-success`, and the `.btn` family (`.sm`, `.primary`,
  `.ghost`, `.danger`). Every settings page header, mono field label, error line and
  settings button now uses them.
- **JS hover/focus hacks removed.** Settings nav links, the settings nav toggle (now
  `.cal-toolbar-button`), app-rail buttons and login inputs used
  `onMouseEnter/onFocus` to mutate `style`; all are CSS `:hover` / `:focus` now.
  Wizard and stats buttons style their disabled state with `:disabled`.
- **Radius tokens.** 68 raw `border-radius: Npx` values in stylesheets mapped to
  `--r-sm/md/lg/xl` (4–6 → sm, 7–9 → md, 10–12 → lg, 14 → xl). Pills/circles untouched.
- **New `modules/settings/settings.css`** (imported by `SettingsLayout`) for settings-only
  classes (admin rows, integrations rows, topbar).

## Why

User request: unify and clean the UI code across the whole app while keeping the exact
same design.

## Files touched

- `apps/web/src/styles.css` — shared primitives, app-rail/login/progress/favorites/
  body-weight/event-link classes, settings nav item, radius tokens.
- `apps/web/src/modules/settings/*.tsx`, `settings.css` — headers, labels, buttons,
  nav, integrations rows.
- `apps/web/src/modules/fitness/{ExerciseStats,SessionWizard,Fitness,BodyMetricLog,RestTimer,WeekStrip}.tsx`, `fitness.css`.
- `apps/web/src/modules/calendar/EventEditor.tsx`, `pages/Calendar.tsx`, `pages/Login.tsx`.
- `apps/web/src/modules/food/{Food,History}.tsx`, `food.css`; `modules/notes/{Notes,Sidebar}.tsx`, `notes.css`.
- `apps/web/src/components/{AppRail,BodyWeightCard,FavoritesEditor,ProgressBar,ToggleRow}.tsx`.

## How the pieces connect

Module CSS loads after `styles.css`, and classes generated for a module were appended to
the end of that module's stylesheet, so they keep the precedence the inline style used
to have over earlier rules. Shared primitives live once in `styles.css`; modules only
add layout. `IconButton` intentionally keeps its variant-driven inline sizing — it is a
single primitive and moving it would let ~40 caller classes start overriding it.

## How to modify this later

- New page header / label / error / button: use the shared class, don't add inline style.
- Inline `style` is for runtime values only (user colors, computed widths/positions).
- Settings-only styling goes in `modules/settings/settings.css`.
