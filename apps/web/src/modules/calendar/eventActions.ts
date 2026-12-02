import { apiCall } from '../../lib/api'
import type { CalendarData, CalendarEvent } from './types'

const isReadOnly = (calendar?: CalendarData) =>
  calendar?.source === 'ics' || calendar?.effective_role === 'viewer'

/** True when the event's calendar accepts edits (not ICS, not view-only). */
export function canEditEvent(event: CalendarEvent, calendars: CalendarData[]) {
  return !isReadOnly(calendars.find((item) => item.id === event.calendar_id))
}

/**
 * Copy events so the earliest lands on `targetStart`. Events from read-only
 * calendars go to the user's "Personal" (or first writable) calendar as
 * single occurrences. Shared by paste (⌘V) and the context-menu Duplicate.
 */
export async function copyEvents(
  events: CalendarEvent[],
  targetStart: Date,
  calendars: CalendarData[],
  occurrenceOnly = false,
): Promise<CalendarEvent[]> {
  const needsDestination = events.some(
    (event) => !canEditEvent(event, calendars),
  )
  const writable = calendars.filter((calendar) => !isReadOnly(calendar))
  const destination =
    writable.find((calendar) => calendar.name.toLowerCase() === 'personal') ??
    writable[0]
  if (needsDestination && !destination)
    throw new Error('Create a writable calendar before copying events.')
  const response = await apiCall('/api/events/copy', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      event_ids: [...new Set(events.map((event) => event.id))],
      target_start: targetStart.toISOString(),
      target_calendar_id: needsDestination ? destination?.id : undefined,
      occurrence_only: occurrenceOnly || needsDestination,
    }),
  })
  if (!response.ok) throw new Error('Could not copy the events.')
  return response.json()
}

/** Delete events; recurring ones lose only the given occurrence. */
export async function deleteEvents(events: CalendarEvent[]) {
  const results = await Promise.all(
    events.map((event) => {
      const query = event.rrule
        ? `?scope=this&occurrence_start=${encodeURIComponent(event.start_at)}`
        : ''
      return apiCall(`/api/events/${event.id}${query}`, { method: 'DELETE' })
    }),
  )
  if (results.some((response) => !response.ok))
    throw new Error('Could not delete some of the events.')
}
