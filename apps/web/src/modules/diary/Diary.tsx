import { useCallback, useEffect, useState } from 'react'
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { format, isValid, parseISO } from 'date-fns'
import { onAssistantChange } from '../../lib/assistant'
import { GoalsView } from '../goals/GoalsView'
import { diaryApi, diaryToday, isoDay, longDay, type EntrySummary } from './api'
import { DiaryShell } from './DiaryShell'
import { DiarySidebar } from './DiarySidebar'
import { EntryList } from './EntryList'
import { EntryView } from './EntryView'
import { PatternsView } from './PatternsView'
import { reflectWithAI } from './reflect'
import './diary.css'

const RECENT = 12

/**
 * /diary shows recent entries; below it: `goals`, `patterns`, `new`, a month (2026-12),
 * a day (2026-12-28), or an entry id.
 */
export function Diary() {
  const navigate = useNavigate()
  const location = useLocation()
  const { view = '' } = useParams<{ view: string }>()
  const draft = location.state as { draft?: string; date?: string } | null
  const [entries, setEntries] = useState<EntrySummary[] | null>(null)
  const [error, setError] = useState('')
  const refresh = useCallback(() => {
    diaryApi.list('2000-01-01', isoDay(new Date())).then(
      (found) => {
        setEntries(found)
        setError('')
      },
      (reason) =>
        setError(
          reason instanceof Error ? reason.message : 'Could not load entries.',
        ),
    )
  }, [])
  useEffect(() => {
    refresh()
    // Entries may have been saved from ChatGPT meanwhile.
    const onReturn = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    document.addEventListener('visibilitychange', onReturn)
    const stopAssistant = onAssistantChange(refresh)
    return () => {
      document.removeEventListener('visibilitychange', onReturn)
      stopAssistant()
    }
  }, [refresh])

  const open = (path: string) => navigate(path ? `/diary/${path}` : '/diary')

  const isMonth = /^\d{4}-\d{2}$/.test(view)
  const isDay = /^\d{4}-\d{2}-\d{2}$/.test(view)
  if (
    (isMonth || isDay) &&
    (!isValid(parseISO(view)) || view > isoDay(new Date()))
  )
    return <Navigate to="/diary" replace />
  // Opened by its address: without a draft key the editor would be remounted,
  // and lose the caret, when the draft becomes an entry.
  if (view === 'new' && !draft?.draft)
    return (
      <Navigate
        to="/diary/new"
        replace
        state={{ draft: location.key, date: diaryToday() }}
      />
    )
  const isEntry =
    !isMonth && !isDay && !['', 'patterns', 'goals'].includes(view)

  const all = entries ?? []
  const openEntry = all.find((entry) => entry.id === view)
  const about = isDay
    ? view
    : isEntry
      ? (openEntry?.date ?? draft?.date ?? (view === 'new' ? diaryToday() : ''))
      : ''
  const write = () => {
    const date = isDay ? view : diaryToday()
    // The draft key keeps the editor mounted when the draft becomes an entry.
    navigate('/diary/new', { state: { draft: String(Date.now()), date } })
  }
  const title = isMonth
    ? format(parseISO(view), 'MMMM yyyy')
    : isDay
      ? longDay(view)
      : 'Diary'

  return (
    <DiaryShell
      title={
        view === 'new'
          ? 'New entry'
          : isEntry
            ? 'Entry'
            : view === 'patterns'
              ? 'Patterns'
              : view === 'goals'
                ? 'Goals'
                : title
      }
      sidebar={
        <DiarySidebar
          entries={all}
          current={isEntry ? about : view}
          onOpen={open}
        />
      }
      action={
        view !== 'goals' &&
        view !== 'new' && (
          <button type="button" className="btn primary sm" onClick={write}>
            New entry
          </button>
        )
      }
    >
      {error && !isEntry && (
        <div className="notes-error" role="alert">
          {error}
        </div>
      )}
      {view === 'patterns' ? (
        <PatternsView entries={all} />
      ) : view === 'goals' ? (
        <GoalsView />
      ) : isEntry ? (
        <EntryView
          key={draft?.draft ?? view}
          id={view === 'new' ? null : view}
          date={draft?.date ?? diaryToday()}
          onChanged={refresh}
          onDeleted={() => navigate('/diary', { replace: true })}
        />
      ) : (
        entries && (
          <EntryList
            title={title}
            entries={
              view
                ? all.filter((entry) => entry.date.startsWith(view))
                : all.slice(0, RECENT)
            }
            empty={
              isDay
                ? 'No entries about this day.'
                : 'No entries yet. Write or dictate whatever is on your mind.'
            }
            onOpen={open}
          >
            {!isMonth && (
              <button
                type="button"
                className="btn ghost"
                onClick={() => reflectWithAI(isDay ? view : diaryToday())}
              >
                Reflect with AI
              </button>
            )}
          </EntryList>
        )
      )}
    </DiaryShell>
  )
}
