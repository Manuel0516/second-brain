import { useState, type ReactNode } from 'react'
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  parseISO,
  startOfWeek,
} from 'date-fns'
import { useSettings } from '../../context/SettingsContext'
import { GoalsIcon } from '../goals/GoalsIcon'
import { diaryToday, isoDay, type EntrySummary } from './api'

/** A month at a glance: days with entries carry a dot. */
function MiniMonth({
  entries,
  start,
  selected,
  onDay,
}: {
  entries: EntrySummary[]
  /** The month shown first, as yyyy-MM. */
  start: string
  /** Highlighted day, if the page is about one. */
  selected: string | null
  onDay: (day: string) => void
}) {
  const { settings } = useSettings()
  const [month, setMonth] = useState(() => parseISO(`${start}-01`))
  const weekStartsOn = settings.week_start === 'sunday' ? 0 : 1
  const days = eachDayOfInterval({
    start: startOfWeek(month, { weekStartsOn }),
    end: endOfWeek(endOfMonth(month), { weekStartsOn }),
  })
  const latest = isoDay(new Date())
  const written = new Set(entries.map((entry) => entry.date))
  return (
    <section className="diary-month" aria-label={format(month, 'MMMM yyyy')}>
      <header>
        <h3>{format(month, 'MMMM yyyy')}</h3>
        <button
          type="button"
          aria-label="Previous month"
          onClick={() => setMonth(addMonths(month, -1))}
        >
          ‹
        </button>
        <button
          type="button"
          aria-label="Next month"
          disabled={isSameMonth(month, new Date())}
          onClick={() => setMonth(addMonths(month, 1))}
        >
          ›
        </button>
      </header>
      <div className="diary-month-grid">
        {days.slice(0, 7).map((day) => (
          <span key={day.getDay()} aria-hidden="true">
            {format(day, 'EEEEE')}
          </span>
        ))}
        {days.map((date) => {
          const day = isoDay(date)
          if (!isSameMonth(date, month)) return <i key={day} />
          const has = written.has(day)
          return (
            <button
              key={day}
              type="button"
              className={[
                has && 'has-entry',
                day === diaryToday() && 'today',
                day === selected && 'selected',
              ]
                .filter(Boolean)
                .join(' ')}
              aria-label={`${format(date, 'd MMMM')}${has ? ', has entries' : ''}`}
              aria-current={day === selected ? 'date' : undefined}
              disabled={day > latest}
              onClick={() => onDay(day)}
            >
              {date.getDate()}
            </button>
          )
        })}
      </div>
    </section>
  )
}

/** Entries are reached by day or month here, never listed one by one. */
export function DiarySidebar({
  entries,
  /** The open path under /diary: '', 'patterns', 'goals', a month or a day. */
  current,
  onOpen,
}: {
  entries: EntrySummary[]
  current: string
  onOpen: (path: string) => void
}) {
  const years = new Map<string, Map<string, number>>()
  for (const { date } of entries) {
    const months = years.get(date.slice(0, 4)) ?? new Map<string, number>()
    const month = date.slice(0, 7)
    months.set(month, (months.get(month) ?? 0) + 1)
    years.set(date.slice(0, 4), months)
  }
  const day = current.length === 10 ? current : null
  const shownMonth = (/^\d/.test(current) ? current : diaryToday()).slice(0, 7)
  const row = (path: string, label: ReactNode, count?: number) => {
    const active = path === current
    return (
      <button
        key={path}
        type="button"
        className={`diary-row${active ? ' selected' : ''}`}
        aria-current={active ? 'page' : undefined}
        onClick={() => onOpen(path)}
      >
        <span>{label}</span>
        {count !== undefined && <small>{count}</small>}
      </button>
    )
  }
  return (
    <nav className="diary-nav" aria-label="Diary">
      {row(
        'goals',
        <>
          <GoalsIcon /> Goals
        </>,
      )}
      {row('', 'Recent')}
      {row('patterns', 'Patterns')}
      <MiniMonth
        key={shownMonth}
        start={shownMonth}
        entries={entries}
        selected={day}
        onDay={onOpen}
      />
      {[...years].map(([year, months], index) => (
        <details key={year} open={index === 0}>
          <summary>{year}</summary>
          {[...months].map(([month, count]) =>
            row(month, format(parseISO(`${month}-01`), 'MMMM'), count),
          )}
        </details>
      ))}
    </nav>
  )
}
