# 0290 — Goals

Date: 2026-12-28
Status: accepted

## What changed
A Goals page inside the Diary (`/diary/goals`, with a flag in the diary sidebar): life goals grouped by the user's own categories,
with an optional note, date and link to a fitness goal, which shows its live progress. Goals can be
checked off and are then kept under Achieved, at the bottom of the page.

The diary's entry list also refreshes when the user comes back to the tab, because entries are
often saved from ChatGPT.

## Why
The user wants one place for resolutions of every kind ("Learn Swedish", "Build a NAS", "Reach
60 kg"), kept extremely general, with the fitness ones linked to Fitness.

## Files touched
- `apps/api/app/models.py`, `alembic/versions/044_life_goals.py` — the `life_goals` table
- `apps/api/app/routes/goals.py`, `app/main.py` — list, create, change, delete
- `apps/api/tests/test_goals.py` — tests
- `apps/web/src/modules/goals/` — page, dialog, API, styles, tests
- `apps/web/src/modules/diary/{Diary,DiarySidebar}.tsx` — the view, its sidebar row, refresh on return
- `docs/product/GOALS_MODULE.md` — the spec

## How the pieces connect
`LifeGoal` (table `life_goals`) is separate from `Goal` (table `goals`), which is the fitness one.
`GET /api/goals` returns the life goals and, through `fitness.list_goals`, every fitness goal with
its current value, so the page joins them by `fitness_goal_id` and the calculation exists once.
`GoalsView` is one view of `Diary`, like `PatternsView`; it has no entry in the main rail by choice.

## How to modify this later
- **New field**: column + migration, `GoalCreate`/`GoalPatch`/`GoalResponse`, `LifeGoal` in
  `goals/api.ts`, and a `Field` in `GoalDialog.tsx`.
- **Suggested categories**: `SUGGESTED` in `GoalDialog.tsx`.
- **Progress from another module**: add it to `_fitness_progress`'s response shape rather than
  storing numbers on the goal.
