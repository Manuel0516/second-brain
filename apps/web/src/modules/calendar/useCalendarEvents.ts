import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { apiCache, apiCall } from '../../lib/api'
import { occurrenceKey, type CalendarEvent } from './types'

interface EventWindow {
  from: number
  to: number
  events: CalendarEvent[]
}
const EMPTY: EventWindow = { from: 0, to: 0, events: [] }
const MAX_WINDOWS = 20

/** Ranges loaded before, newest first; shown at once while a fresh one loads. */
const visited = () =>
  (apiCache.get('events') as EventWindow[] | undefined) ?? []

const visitedCovering = (from: number, to: number) =>
  visited().find((item) => item.from <= from && item.to >= to)

/** After any change to events: a visited range must not bring back the old ones. */
export const forgetVisitedEvents = () => apiCache.delete('events')

function useEventsWithin(events: CalendarEvent[], from: number, to: number) {
  return useMemo(
    () =>
      events.filter(
        (event) =>
          Date.parse(event.start_at) < to && Date.parse(event.end_at) > from,
      ),
    [events, from, to],
  )
}

/**
 * Events between two local midnights. `paddingDays` more are loaded on each
 * side, so stepping to the next range already has its events; only those
 * inside the range are returned.
 */
export function useCalendarEvents(
  from: number,
  to: number,
  paddingDays: number,
  refresh: number,
  onError: (message: string) => void,
) {
  const [loaded, setLoaded] = useState<EventWindow>(
    () => visitedCovering(from, to) ?? visited()[0] ?? EMPTY,
  )
  if (loaded.from > from || loaded.to < to) {
    const earlier = visitedCovering(from, to)
    if (earlier) setLoaded(earlier)
  }
  // Only the newest request may answer: an older, slower one would put back
  // events from a range that has been left.
  const request = useRef<AbortController | null>(null)

  const load = useCallback(() => {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    const start = new Date(from)
    start.setDate(start.getDate() - paddingDays)
    const end = new Date(to)
    end.setDate(end.getDate() + paddingDays)
    apiCall(
      `/api/events?from_date=${start.toISOString()}&to_date=${end.toISOString()}`,
      { signal: controller.signal },
    )
      .then(async (response) => {
        if (!response.ok) return
        const events = (await response.json()) as CalendarEvent[]
        if (controller.signal.aborted) return
        const next = { from: start.getTime(), to: end.getTime(), events }
        apiCache.set('events', [next, ...visited()].slice(0, MAX_WINDOWS))
        setLoaded(next)
      })
      .catch(() => {
        if (!controller.signal.aborted)
          onError('Could not load calendar events.')
      })
  }, [from, to, paddingDays, onError])

  useEffect(() => {
    load()
    return () => request.current?.abort()
  }, [load, refresh])

  const reload = useCallback(() => {
    forgetVisitedEvents()
    load()
  }, [load])

  const setEvents = useCallback(
    (change: (events: CalendarEvent[]) => CalendarEvent[]) =>
      setLoaded((current) => ({ ...current, events: change(current.events) })),
    [],
  )

  const events = useEventsWithin(loaded.events, from, to)
  return { events, setEvents, reload }
}

/**
 * The grid's events with the editor's preview in place of what it replaces:
 * the occurrence being edited and, once saved, the event it became.
 */
export function withPreview(
  events: CalendarEvent[],
  draft: Partial<CalendarEvent> | null | undefined,
  replaceKey: string | null | undefined,
): CalendarEvent[] {
  const start = Date.parse(draft?.start_at ?? '')
  if (!draft?.start_at || Number.isNaN(start)) return events
  return [
    // Only single occurrences are hidden, never a recurring event's siblings.
    ...events.filter(
      (event) =>
        occurrenceKey(event) !== replaceKey &&
        !(event.id === draft.id && Date.parse(event.start_at) === start),
    ),
    {
      ...draft,
      id: draft.id ?? '__draft__',
      calendar_id: draft.calendar_id ?? '',
      title: draft.title || 'Untitled event',
      start_at: draft.start_at,
      end_at: draft.end_at ?? draft.start_at,
      all_day: draft.all_day ?? false,
      timezone:
        draft.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    },
  ]
}
