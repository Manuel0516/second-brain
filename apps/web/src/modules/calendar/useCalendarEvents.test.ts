import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { CalendarEvent } from './types'
import {
  forgetVisitedEvents,
  useCalendarEvents,
  withPreview,
} from './useCalendarEvents'

const WEEK = 7
const midnight = (day: number) => new Date(2026, 5, day).getTime()
const eventOn = (day: number, title = `Day ${day}`): CalendarEvent => ({
  id: `event-${day}`,
  calendar_id: 'calendar-1',
  title,
  start_at: new Date(2026, 5, day, 10).toISOString(),
  end_at: new Date(2026, 5, day, 11).toISOString(),
  all_day: false,
  timezone: 'UTC',
})

let answers: Array<(events: CalendarEvent[]) => void>
beforeEach(() => {
  answers = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(
    () =>
      new Promise((resolve) =>
        answers.push((events) =>
          resolve(new Response(JSON.stringify(events), { status: 200 })),
        ),
      ),
  )
})
afterEach(() => vi.restoreAllMocks())

const view = (start: number, onError = vi.fn()) =>
  renderHook(
    ({ day }) =>
      useCalendarEvents(midnight(day), midnight(day + WEEK), WEEK, 0, onError),
    { initialProps: { day: start } },
  )
const titles = (hook: ReturnType<typeof view>) =>
  hook.result.current.events.map((event) => event.title)

it('has the next week ready, and only shows the week asked for', async () => {
  const hook = view(8)
  act(() => answers[0]([eventOn(9), eventOn(16)]))
  await waitFor(() => expect(titles(hook)).toEqual(['Day 9']))

  hook.rerender({ day: 15 })
  expect(titles(hook)).toEqual(['Day 16'])
})

it('shows a visited week at once, but not after its events changed', async () => {
  const hook = view(1)
  act(() => answers[0]([eventOn(2)]))
  await waitFor(() => expect(titles(hook)).toEqual(['Day 2']))
  hook.rerender({ day: 22 })
  act(() => answers[1]([eventOn(23)]))
  await waitFor(() => expect(titles(hook)).toEqual(['Day 23']))

  hook.rerender({ day: 1 })
  expect(titles(hook)).toEqual(['Day 2'])

  hook.rerender({ day: 22 })
  forgetVisitedEvents()
  hook.rerender({ day: 1 })
  expect(titles(hook)).toEqual([])
})

it('ignores the late answer for a week that was left', async () => {
  const onError = vi.fn()
  const hook = view(1, onError)
  hook.rerender({ day: 2 })
  act(() => answers[1]([eventOn(3, 'New')]))
  await waitFor(() => expect(titles(hook)).toEqual(['New']))
  await act(async () => answers[0]([eventOn(3, 'Old')]))
  expect(titles(hook)).toEqual(['New'])
  expect(onError).not.toHaveBeenCalled()
})

it('never shows a saved event beside its own preview', () => {
  const saved = eventOn(9)
  // The server writes the same moment without milliseconds.
  const refreshed = { ...saved, start_at: saved.start_at.replace('.000', '') }
  expect(withPreview([refreshed, eventOn(10)], saved, null)).toEqual([
    eventOn(10),
    saved,
  ])
})
