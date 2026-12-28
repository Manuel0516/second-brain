# Diary module

## Purpose

A long-running personal study with one participant. Three layers:

1. **Observation** — what happened. Read from calendar, training, food, wardrobe and weather.
2. **Reflection** — how it felt. Four taps, hours slept, and free text or a short conversation.
3. **Discovery** — associations between the two, checked statistically.

The rule that decides every trade-off: **recording a day must cost almost no effort.** Never ask
for something another module already knows. Nothing is mandatory; a missing value stays missing
and is never counted as zero.

## Entries

- An entry exists only because the user made it. "New entry" opens a draft; the first tap or
  keystroke creates it. Opening a day or a draft saves nothing. A day can have several entries.
- Mood, energy, focus and stress from 1 to 5; choosing the current value again clears it.
- Sleep is the night before the day. There is no wearable import yet, so it is typed or told.
- The text is an ordinary page (`type = "diary"`): same editor, mentions, backlinks and search.
  It is not in the Notes tree. Deleting moves it to the Notes trash; restoring brings back the
  ratings too.
- "Today" lasts until 04:00, so writing after midnight belongs to the evening before. Future days
  are refused.

## Writing and dictating

- The text comes first on the page; ratings and the day's facts are below it. A new entry opens
  with the caret in the text.
- **Dictate** adds what is said at the caret. It uses the browser's own speech recognition, not the
  assistant, and is hidden where the browser has none. The browser maker may process the audio on
  its servers. Listening goes on through pauses until Stop, or until the entry is left.
- Reflecting with the assistant is a secondary choice, never needed.

## The day around an entry

- **Outfit**: chosen on the entry and stored as the wardrobe's own schedule, so both always agree.
  Choosing another replaces the event the wardrobe made; the user's own events are never removed.
- Events, training, food and weather are shown as recorded. Weather is optional and uses
  the city from Settings → Wardrobe, unless the day has its own place.
- **Where you were**: a small pin button beside the weather sets another town for a day spent
  elsewhere; ChatGPT can set it too. It belongs to the day, so all its
  entries share it. The weather line names the town that was found; add the country if it is the
  wrong one. Empty means the usual city. Weather reaches back 92 days.

## Finding entries

The sidebar never lists entries one by one. It has Goals (see `GOALS_MODULE.md`), Recent, Patterns, a small calendar with a dot
on days that have entries, and months with their number of entries, grouped by year.

## Evening check-in

"Reflect with AI" opens the assistant in a new conversation with the `diary-check-in` skill:
it reads the day, asks two to four questions about it, asks for missing ratings, and saves once at the end:
into the open entry, or as a new one. It
must never guess a rating. ChatGPT can do the same through the MCP tools. In both cases the
day's data and entry are sent to that AI provider; without a check-in they stay in the app.

## Patterns

- Starts at 21 rated days. Below that, almost anything looks like a pattern.
- Each rating is compared with each factor on the same day, the day after and two days after
  (weather: same day; outfit: same day; sleep: up to the day after).
- Shown only when it survives a false-discovery limit of 10% over everything tested, corrected
  for consecutive days resembling each other, and is not trivially small.
- Outfits and garments count when worn on at least 5 rated days, and not worn on 5 others where
  the outfit is known. A garment that only ever comes with one outfit is reported as that outfit.
- Several entries about a day count as one day, with their average.
- Always worded as an association, with both averages and the number of combinations tried.

## Not included

- Curves with a best middle ("focus peaks at 70% busy"): only more/less relations are detected.
- Social contact or type of work as factors: events carry no such label yet.
- Structured experiments. "Plan an experiment" starts a conversation; nothing tracks it yet.
- Automatic sleep import.
