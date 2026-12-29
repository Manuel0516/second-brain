import { useMemo, useState } from 'react'
import type { CalendarData, CalendarEvent } from './types'
import { useCalendarEvents, withPreview } from './useCalendarEvents'
import { EventContextMenu, type EventMenuTarget } from './EventContextMenu'

interface Props {
  monthDate: Date
  calendars: CalendarData[]
  refresh: number
  onCreate: (start: Date) => void
  onEdit: (event: CalendarEvent) => void
  draftEvent?: Partial<CalendarEvent> | null
  draftReplaceKey?: string | null
}

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString()
const isWeekend = (d: Date) => d.getDay() === 0 || d.getDay() === 6
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

// Six Monday-first weeks covering the month the date falls in.
function monthGrid(monthDate: Date): Date[] {
  const first = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1)
  const offset = (first.getDay() + 6) % 7 // Monday = 0
  const start = new Date(first)
  start.setDate(first.getDate() - offset)
  return Array.from({ length: 42 }, (_, i) => {
    const d = new Date(start)
    d.setDate(start.getDate() + i)
    return d
  })
}

export function MonthView({
  monthDate,
  calendars,
  refresh,
  onCreate,
  onEdit,
  draftEvent,
  draftReplaceKey,
}: Props) {
  const [menu, setMenu] = useState<EventMenuTarget | null>(null)
  const [error, setError] = useState('')
  const cells = useMemo(() => monthGrid(monthDate), [monthDate])
  const month = monthDate.getMonth()
  const today = new Date()

  const { events, reload } = useCalendarEvents(
    cells[0].getTime(),
    new Date(cells[41]).setDate(cells[41].getDate() + 1),
    // The next month's grid starts at most five weeks further on.
    35,
    refresh,
    setError,
  )

  const weeks = useMemo(
    () => Array.from({ length: 6 }, (_, w) => cells.slice(w * 7, w * 7 + 7)),
    [cells],
  )

  const previewEvents = withPreview(events, draftEvent, draftReplaceKey)
  const eventsByDay = new Map<string, CalendarEvent[]>()
  for (const event of [...previewEvents].sort((a, b) =>
    a.start_at.localeCompare(b.start_at),
  )) {
    const key = new Date(event.start_at).toDateString()
    eventsByDay.set(key, [...(eventsByDay.get(key) ?? []), event])
  }

  return (
    <div className="month-view">
      {error && (
        <p className="calendar-interaction-error" role="alert">
          {error}
        </p>
      )}
      <EventContextMenu
        target={menu}
        calendars={calendars}
        onClose={() => setMenu(null)}
        onOpen={onEdit}
        onChanged={() => {
          setError('')
          reload()
        }}
        onError={setError}
      />
      <div className="month-weekdays">
        {WEEKDAYS.map((label, i) => (
          <div key={label} className={i >= 5 ? 'weekend' : ''}>
            {label}
          </div>
        ))}
      </div>
      <div className="month-grid">
        {weeks.map((week, wi) => (
          <div className="month-week" key={wi}>
            {week.map((day) => {
              const outside = day.getMonth() !== month
              const isToday = sameDay(day, today)
              const dayEvents = eventsByDay.get(day.toDateString()) ?? []
              return (
                <div
                  key={day.toISOString()}
                  className={`month-cell ${outside ? 'outside' : ''}`}
                  role="button"
                  tabIndex={0}
                  aria-label={`Create event on ${day.toDateString()}`}
                  onClick={() => onCreate(day)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      onCreate(day)
                    }
                  }}
                >
                  <div
                    className={`month-daynum ${isToday ? 'today' : ''} ${
                      isWeekend(day) && !isToday ? 'weekend' : ''
                    }`}
                  >
                    {day.getDate()}
                  </div>
                  {dayEvents.slice(0, 3).map((event) => {
                    const calendar = calendars.find(
                      (item) => item.id === event.calendar_id,
                    )
                    const color =
                      event.color_override || calendar?.color || '#5B8AFD'
                    return (
                      <button
                        key={`${event.id}-${event.start_at}`}
                        className={`month-event ${event.id === '__draft__' ? 'draft' : ''}`}
                        style={{ background: `${color}22`, color }}
                        onClick={(e) => {
                          e.stopPropagation()
                          onEdit(event)
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault()
                          e.stopPropagation()
                          if (event.id === '__draft__') return
                          setMenu({ event, x: e.clientX, y: e.clientY })
                        }}
                      >
                        {event.icon && (
                          <span className="event-icon-glyph">{event.icon}</span>
                        )}
                        <span>{event.title}</span>
                      </button>
                    )
                  })}
                  {dayEvents.length > 3 && (
                    <div className="month-more">
                      +{dayEvents.length - 3} more
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}
