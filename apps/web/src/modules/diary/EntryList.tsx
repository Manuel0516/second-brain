import { format, parseISO } from 'date-fns'
import { useSettings } from '../../context/SettingsContext'
import { RATINGS, type EntrySummary } from './api'

function ratingsLine(entry: EntrySummary) {
  return [
    ...RATINGS.flatMap((name) =>
      entry[name] === null ? [] : [`${name} ${entry[name]}`],
    ),
    ...(entry.sleep_hours === null ? [] : [`${entry.sleep_hours} h sleep`]),
  ].join(' · ')
}

/** Entries as cards, newest first. */
export function EntryList({
  title,
  entries,
  empty,
  onOpen,
  children,
}: {
  title: string
  entries: EntrySummary[]
  empty: string
  onOpen: (id: string) => void
  /** Buttons beside the title. */
  children: React.ReactNode
}) {
  const { settings } = useSettings()
  const time = settings.time_format === '12h' ? 'h:mm a' : 'HH:mm'
  return (
    <main className="notes-page diary-page">
      <div className="diary-head">
        <h1>{title}</h1>
        <div className="diary-actions">{children}</div>
      </div>
      {entries.length === 0 ? (
        <p className="diary-note">{empty}</p>
      ) : (
        <div className="notes-recent diary-entries">
          {entries.map((entry) => (
            <button
              key={entry.id}
              type="button"
              onClick={() => onOpen(entry.id)}
            >
              <span>
                {format(parseISO(entry.date), 'EEE d MMM')}
                <small>{format(parseISO(entry.created_at), time)}</small>
              </span>
              {entry.excerpt && <p>{entry.excerpt}</p>}
              <small>{ratingsLine(entry)}</small>
            </button>
          ))}
        </div>
      )}
    </main>
  )
}
