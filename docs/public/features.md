# Feature guide

Second Brain treats calendar events, notes, workouts, and meals as connected
parts of one system. The interface is fully responsive; the same workflows are
available on desktop and mobile.

## Calendar

![Calendar views and event editing](../assets/calendar.gif)

- Switch between day, adaptive week, and month views.
- Create multiple color-coded local calendars and hide them independently.
- Create timed or all-day events with icons, locations, links, reminders, and
  recurring schedules.
- Edit a single occurrence, future occurrences, or an entire recurring series.
- Copy, move, and batch-edit selected events.
- Connect Google calendars through OAuth or subscribe to read-only ICS feeds.
- Share a calendar with another local account as a viewer or editor.
- Draft a note, planned workout, or planned meal directly from an event.

### Connected workflow: event → workout

![Opening a workout from its linked calendar event](../assets/connections.gif)

Create a planned workout from an event and Second Brain keeps a typed
relationship between the records. The event shows the linked workout, selecting
it opens that exact workout in Fitness, and fields managed by the destination
record are protected from conflicting edits. Event → note and event → meal use
the same connected workflow.

## Notes and pages

![Nested notes and rich content](../assets/notes.gif)

- Build a nested page tree with icons, covers, drag ordering, and trash restore.
- Write rich content with headings, tasks, lists, callouts, code, math, tables,
  images, bookmarks, and multi-column layouts.
- Search titles and content across the workspace.
- Mention other pages and inspect backlinks.
- Link pages to calendar events and other pages.
- Find any note or event with Ctrl/⌘ K, and turn pages into reusable templates.
- Share a page with another account and collaborate through persisted CRDT
  updates.
- Export a page as PDF.

## Diary

- Rate mood, energy, focus, and stress with one tap each, and note hours slept.
- Entries exist only when you make them; browse them by day or month.
- Pick the outfit of the day, and see what the app already knows about it:
  events, training, food, and weather.
- Write in the same editor as notes, or dictate with your browser's speech
  recognition. Reflecting with the assistant is optional.
- After three weeks, see which patterns stand out from chance, outfits included,
  always presented as associations rather than causes.

## Goals

- Keep life goals and resolutions in the Diary, in your own categories, from a habit to a big
  project; only a title is needed.
- Link a goal to a fitness goal to see its live progress.
- Check goals off and look back at what you achieved.

## Fitness

![Workout planning and progress analytics](../assets/fitness.gif)

- Plan a workout from Fitness or from a calendar event.
- Run a live strength or cardio session with set tracking and a rest timer.
- Log previous workouts, RPE, per-set feeling, distance, and duration.
- Maintain a personal exercise library.
- Track body weight, weekly frequency, and strength or body-metric goals.
- Inspect personal records, estimated one-rep max, training volume, maximum
  weight, body-weight trends, and session feeling.

## Food

![Nutrition targets, trends, and meal history](../assets/food.gif)

- Plan or log breakfast, lunch, dinner, and snacks.
- Track calories, protein, carbohydrates, fat, water, vegetables, and fruit.
- Set per-user daily targets and review weekly progress at a glance.
- Attach multiple photos and optionally estimate nutrition through OpenRouter.
- Review calorie, hydration, produce, and body-weight trends.
- Open, edit, or remove entries from the meal history.
- Plan a meal from a calendar event and keep both records synchronized.

## Embedded assistant

The assistant opens from every authenticated screen and works against the same
API used by the interface.

- Ask questions across calendar, notes, diary, fitness, and food data.
- Create or update records through explicit tools.
- Require confirmation for writes and higher-risk actions.
- Review and undo supported actions.
- Control individual capabilities, memories, skills, and conversation history.
- Import or export the assistant's knowledge bundle.
- Connect a Telegram bot through a short-lived device approval flow.

AI features require a configured provider. Core calendar, notes, fitness, and
food workflows work without one.

## Accounts, sharing, and settings

- Password login with secure cookies, refresh-token rotation, rate limiting,
  and optional TOTP two-factor authentication.
- Admin-only account creation, role management, deactivation, and test-account
  controls.
- Page and calendar sharing between local accounts.
- Dark, light, and system themes plus multiple visual styles.
- Timezone, week-start, time-format, calendar, editor, fitness, food, and AI
  preferences.
- JSON data export from Settings.

## Mobile

![Second Brain on a phone-sized viewport](../assets/mobile.gif)

At narrow widths, navigation collapses into drawers, the calendar adapts its
visible day range, action bars wrap for touch, and module sidebars become
on-demand panels. No separate mobile app is required.
