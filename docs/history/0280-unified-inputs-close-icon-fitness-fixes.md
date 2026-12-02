# 0280 — Unified inputs, one close icon, decimal weights, unfiltered exercise picker

Date: 2026-12-02
Status: accepted

## What changed

- **Canonical form control.** `styles.css` now has one rule (`/* Canonical form control */`)
  covering `.cal-field input/textarea/select`, a new `.input` class, and the module
  inputs that used to restyle themselves (fitness goal/live-note/log-past search, food
  meal-log + planned note, assistant secure field, notes link popover + property config,
  share manager, event link search, wardrobe search). Their module CSS now carries only
  layout. ~30 inline `style={{…}}` inputs/selects in settings (General, Calendar, Admin,
  Calendar integrations), fitness (body metrics, session wizard, log past) and
  FavoritesEditor were switched to `className="input"`, dropping their JS
  `onFocus/onBlur` style hacks. Login and the event editor are intentionally unchanged.
- **Phone date inputs.** Same block caps date/time inputs to `max-width: 100%`, and on
  touch devices drops native appearance and left-aligns the value so they no longer
  overflow their column (the body-metrics form bug).
- **One close icon.** New `components/CloseIcon.tsx`. Every `×` / `✕` text glyph and every
  duplicated inline close SVG (24 files) now renders `<CloseIcon />`.
- **Body metrics form** rebuilt on `.cal-card` + `Field` + `.cal-card-actions .primary`.
- **Decimal weights.** `units.ts` gains `parseDecimal` (accepts `22.5` and `22,5`);
  weight inputs in live session, log-past, history editor and body metrics are
  `type="text" inputMode="decimal"`. Log-past no longer truncates with `parseInt`.
  Display rounding went from 0.1 to 0.01 so 1.25 kg plates survive.
- **Exercise picker.** `mergeExerciseCandidates(dbExercises)` returns only exercises that
  exist, alphabetically — no session-type preset list or ordering.

## Why

User request: X buttons looked inconsistent, date inputs broke on phones, all text
inputs should share one format, fitness should accept non-integer weights, and the
planning picker should list existing exercises without a default set.

## Files touched

- `apps/web/src/styles.css` — canonical control + focus + date/time fix; stripped
  duplicate props from `.event-link-search input`.
- `apps/web/src/components/CloseIcon.tsx` — new shared icon.
- `apps/web/src/modules/fitness/{units.ts,units.test.ts,BodyMetricForm.tsx,LogPastModal.tsx,LiveSession.tsx,SessionForm.tsx,Fitness.tsx,exerciseLibrary.tsx,SessionWizard.tsx,fitness.css}`
  — decimals, picker source, form rebuild, input classes.
- `apps/web/src/modules/{food/food.css,assistant/assistant.css,notes/notes.css,wardrobe/wardrobe.css}`,
  `apps/web/src/components/ShareManager.css` — duplicated input styling removed.
- `apps/web/src/modules/settings/{GeneralSettings,CalendarSettings,AdminSettings,CalendarIntegrations}.tsx`,
  `apps/web/src/components/FavoritesEditor.tsx` — inline input styles → `.input`.
- Close-glyph swaps across calendar, notes, food, fitness, assistant, settings, wardrobe,
  `SwipeReveal`, `ShareManager`.
- `docs/design/STYLE_GUIDE.md` — documents the canonical control and `CloseIcon`.

## How the pieces connect

Module stylesheets load after `styles.css`, so any module rule that re-declared border,
background, font or padding used to win and drift. Those props are now gone from module
rules; the selectors are listed in the canonical group instead, so one rule decides the
look and modules only size things. Food keeps its own `--food-accent` focus ring.

## How to modify this later

- Change input look: edit the canonical block in `styles.css` only.
- New input: put it in a `Field` / `.cal-field`, or give it `className="input"`.
- Borderless/inline controls (notes title, live set cells, composer, prompt bars) keep
  their own class and must not use `.input`.
- Exercise picker ordering: `mergeExerciseCandidates` in `exerciseLibrary.tsx`
  (shared by SessionWizard and LiveSession).
