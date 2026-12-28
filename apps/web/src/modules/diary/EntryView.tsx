import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { format, parseISO } from 'date-fns'
import type { JSONContent } from '@tiptap/react'
import { Card } from '../../components/Card'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { DictateButton } from '../../components/DictateButton'
import { Dropdown } from '../../components/Dropdown'
import { IconButton } from '../../components/IconButton'
import { Segmented } from '../../components/Segmented'
import { useSettings } from '../../context/SettingsContext'
import { onAssistantChange } from '../../lib/assistant'
import { notesApi } from '../notes/api'
import {
  BlockEditor,
  type BlockEditorHandle,
} from '../notes/editor/BlockEditor'
import { useNoteCollaboration } from '../notes/NoteCollaboration'
import { SaveStatus } from '../notes/PageView'
import { pageSaver } from '../notes/pageSaver'
import { EMPTY_DOCUMENT, type SearchResult } from '../notes/types'
import { wardrobeRequest, type Outfit } from '../wardrobe/api'
import { reflectWithAI } from './reflect'
import {
  diaryApi,
  longDay,
  RATINGS,
  type DiaryDay,
  type EntryPatch,
  type EntrySummary,
  type Rating,
} from './api'

const STEPS = ['1', '2', '3', '4', '5']
const SCALE: Record<Rating, { label: string; words: string[] }> = {
  mood: { label: 'Mood', words: ['Awful', 'Low', 'Okay', 'Good', 'Great'] },
  energy: {
    label: 'Energy',
    words: ['Drained', 'Low', 'Okay', 'Good', 'Full'],
  },
  focus: {
    label: 'Focus',
    words: ['Scattered', 'Poor', 'Okay', 'Good', 'Sharp'],
  },
  stress: {
    label: 'Stress',
    words: ['Calm', 'Light', 'Some', 'High', 'Extreme'],
  },
}

const sameJson = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b)

function plural(count: number, one: string, many = `${one}s`) {
  return `${count} ${count === 1 ? one : many}`
}

/** Written to the wardrobe's own schedule, so both always agree. */
function OutfitOfTheDay({
  day,
  onDay,
}: {
  day: DiaryDay
  onDay: (day: DiaryDay) => void
}) {
  const [outfits, setOutfits] = useState<Outfit[] | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let active = true
    wardrobeRequest<Outfit[]>('outfits').then(
      (found) => active && setOutfits(found),
      () => active && setError('Could not load your outfits.'),
    )
    return () => {
      active = false
    }
  }, [])
  const worn = day.observations.outfits[0]
  const choose = async (id: string) => {
    if (busy) return
    setBusy(true)
    try {
      onDay(await diaryApi.setOutfit(day.date, id || null))
      setError('')
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : 'Could not save the outfit.',
      )
    } finally {
      setBusy(false)
    }
  }
  if (outfits?.length === 0)
    return <Link to="/wardrobe?tab=outfits">Add outfits to your wardrobe</Link>
  return (
    <>
      <Dropdown
        ariaLabel="Outfit of the day"
        value={worn?.id ?? ''}
        options={[
          { value: '', label: 'Not recorded' },
          ...(outfits ?? (worn ? [worn] : [])).map(({ id, name }) => ({
            value: id,
            label: name,
          })),
        ]}
        onChange={(id) => void choose(id)}
      />
      {worn && worn.garments.length > 0 && (
        <p className="diary-note">{worn.garments.join(', ')}</p>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  )
}

/**
 * The weather, with a small button for a day spent somewhere other than the
 * usual city. An empty town goes back to that city.
 */
function WeatherOfTheDay({
  day,
  onPlace,
}: {
  day: DiaryDay
  onPlace: (place: string) => Promise<void>
}) {
  const { weather, weather_city: usual } = day
  const place = day.place ?? ''
  const [draft, setDraft] = useState<string | null>(null)
  const [error, setError] = useState('')
  const close = () => {
    setDraft(null)
    setError('')
  }
  const commit = async () => {
    const next = draft?.trim() ?? place
    try {
      if (next !== place) await onPlace(next)
      close()
    } catch (reason) {
      // Stays open, to correct the town.
      setError(
        reason instanceof Error ? reason.message : 'Could not save that.',
      )
    }
  }
  if (draft !== null)
    return (
      <>
        <input
          className="input diary-place"
          aria-label="Where you were"
          placeholder={usual || 'Town you were in'}
          // eslint-disable-next-line jsx-a11y/no-autofocus -- opened by its button
          autoFocus
          maxLength={200}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => void commit()}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur()
            if (event.key === 'Escape') close()
          }}
        />
        {error && <p role="alert">{error}</p>}
      </>
    )
  return (
    <div className="diary-weather">
      <span>
        {weather
          ? [
              weather.place || place || usual,
              `${Math.round(weather.min_c)}–${Math.round(weather.max_c)} °C`,
              `${weather.sunshine_hours} h sun`,
              `${weather.rain_mm} mm rain`,
            ].join(' · ')
          : place ||
            usual || (
              <Link to="/settings/wardrobe">Set your city to include it</Link>
            )}
      </span>
      <button
        type="button"
        aria-label="Change where you were"
        title="Change where you were"
        onClick={() => setDraft(place)}
      >
        <svg
          width="13"
          height="13"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M10 17.5s5.5-5 5.5-9a5.5 5.5 0 00-11 0c0 4 5.5 9 5.5 9z" />
          <circle cx="10" cy="8.5" r="1.8" />
        </svg>
      </button>
    </div>
  )
}

function Observed({
  day,
  onDay,
  onPlace,
}: {
  day: DiaryDay
  onDay: (day: DiaryDay) => void
  onPlace: (place: string) => Promise<void>
}) {
  const seen = day.observations
  const { settings } = useSettings()
  const time = settings.time_format === '12h' ? 'h:mm a' : 'HH:mm'
  const food = [
    seen.meals_logged && plural(seen.meals_logged, 'meal'),
    seen.calories && `${Math.round(seen.calories)} kcal`,
    seen.protein_g && `${Math.round(seen.protein_g)} g protein`,
    seen.water_units && `${plural(seen.water_units, 'glass', 'glasses')} water`,
    seen.veg_fruit_units && `${seen.veg_fruit_units} fruit & veg`,
  ].filter(Boolean)
  const rows: [string, React.ReactNode][] = [
    ['Outfit', <OutfitOfTheDay key="outfit" day={day} onDay={onDay} />],
  ]
  if (seen.events.length)
    rows.push([
      'Calendar',
      <ul key="events">
        {seen.events.map((event, index) => (
          <li key={index}>
            <time>
              {event.all_day
                ? 'All day'
                : format(parseISO(event.start_at), time)}
            </time>
            <span>
              {event.icon} {event.title}
            </span>
          </li>
        ))}
      </ul>,
    ])
  if (seen.workouts.length)
    rows.push([
      'Training',
      [
        seen.workouts.join(', '),
        seen.training_sets && plural(seen.training_sets, 'set'),
      ]
        .filter(Boolean)
        .join(' · '),
    ])
  if (food.length) rows.push(['Food', food.join(' · ')])
  rows.push([
    'Weather',
    <WeatherOfTheDay key="weather" day={day} onPlace={onPlace} />,
  ])
  return (
    <Card className="diary-observed" animate={false}>
      <div className="cal-card-head">
        <h3>What happened</h3>
      </div>
      <dl>
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </Card>
  )
}

/** Weather already on screen, while it is still about the same town. */
const sameTown = (current: DiaryDay | null, next: DiaryDay) =>
  current?.place === next.place ? (current?.weather ?? null) : null

function SleepField({
  value,
  onChange,
}: {
  value: number | null
  onChange: (hours: number | null) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const shown = draft ?? (value === null ? '' : String(value))
  const commit = () => {
    if (draft === null) return
    const hours = draft.trim() === '' ? null : Number(draft.replace(',', '.'))
    setDraft(null)
    if (hours !== null && !(hours >= 0 && hours <= 24)) return
    if (hours !== value) onChange(hours)
  }
  return (
    <label className="cal-field diary-sleep">
      <span>Slept last night</span>
      <span className="diary-sleep-input">
        <input
          type="text"
          inputMode="decimal"
          placeholder="7.5"
          value={shown}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) =>
            event.key === 'Enter' && event.currentTarget.blur()
          }
        />
        hours
      </span>
    </label>
  )
}

/** Save state, plus text added elsewhere (assistant, ChatGPT, another device). */
function LiveStatus({
  pageId,
  onContent,
  onReconnect,
}: {
  pageId: string
  onContent: (content: JSONContent) => void
  onReconnect: () => void
}) {
  const { presence } = useNoteCollaboration(
    pageId,
    (patch) => patch.content && onContent(patch.content),
    onReconnect,
  )
  return <SaveStatus pageId={pageId} presence={presence} />
}

type Ratings = Pick<EntrySummary, Rating | 'sleep_hours'>
const UNRATED: Ratings = {
  mood: null,
  energy: null,
  focus: null,
  stress: null,
  sleep_hours: null,
}

/**
 * One entry, or a draft (`id` null) that becomes one at the first tap or
 * keystroke. Mount with a key that survives that moment: the draft's state
 * and the caret carry over.
 */
export function EntryView({
  id,
  date: draftDate,
  onChanged,
  onDeleted,
}: {
  id: string | null
  date: string
  /** Something the lists show about this entry changed. */
  onChanged: () => void
  onDeleted: () => void
}) {
  const navigate = useNavigate()
  const location = useLocation()
  const { settings } = useSettings()
  const [entryId, setEntryId] = useState(id)
  const [date, setDate] = useState(id ? null : draftDate)
  const [createdAt, setCreatedAt] = useState<string | null>(null)
  const [ratings, setRatings] = useState(UNRATED)
  const [day, setDay] = useState<DiaryDay | null>(null)
  const [error, setError] = useState('')
  const [content, setContent] = useState<JSONContent>(EMPTY_DOCUMENT)
  const [deleting, setDeleting] = useState(false)
  /** Typed here and not yet handed to the save queue. */
  const dirty = useRef(false)
  const entry = useRef(id ? Promise.resolve(id) : null)
  const mounted = useRef(true)
  const editorRef = useRef<BlockEditorHandle>(null)
  /** Rating changes made here, and how many the server has answered. */
  const patchesMade = useRef(0)
  const patchesDone = useRef(0)
  const patches = useRef<Promise<unknown>>(Promise.resolve())

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const showContent = useCallback((next: JSONContent) => {
    setContent((current) => (sameJson(current, next) ? current : next))
  }, [])

  const load = useCallback(async () => {
    if (!entryId) return
    const startedAt = pageSaver.now()
    const answered = patchesDone.current
    try {
      const fetched = await diaryApi.entry(entryId)
      setDate(fetched.date)
      setCreatedAt(fetched.created_at)
      setError('')
      if (patchesMade.current === answered)
        setRatings({
          mood: fetched.mood,
          energy: fetched.energy,
          focus: fetched.focus,
          stress: fetched.stress,
          sleep_hours: fetched.sleep_hours,
        })
      // Writing that started or was saved during the request is newer than it.
      const stale =
        dirty.current ||
        pageSaver.isEditing(entryId) ||
        'content' in pageSaver.unsaved(entryId) ||
        pageSaver.changedSince(entryId, startedAt)
      if (!stale) showContent(fetched.content)
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : 'Could not load this entry.',
      )
    }
  }, [entryId, showContent])

  const loadDay = useCallback(async () => {
    if (!date) return
    try {
      const found = await diaryApi.day(date)
      setDay((current) => ({
        ...found,
        weather: found.weather ?? sameTown(current, found),
      }))
      if (found.weather || !(found.place ?? found.weather_city)) return
      const { place, weather } = await diaryApi.day(date, true)
      setDay((current) => current && { ...current, place, weather })
    } catch {
      setError('Could not load what happened that day.')
    }
  }, [date])

  useEffect(() => {
    // State is only set once the request settles, never synchronously.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load()
  }, [load])
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadDay()
  }, [loadDay])
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== 'visible') return
      void load()
      void loadDay()
    }
    document.addEventListener('visibilitychange', refresh)
    const stopAssistant = onAssistantChange(refresh)
    const stopSaved = pageSaver.onSaved(onChanged)
    const stopError = pageSaver.onError(() =>
      setError('Could not save. Your changes are kept and will be retried.'),
    )
    return () => {
      document.removeEventListener('visibilitychange', refresh)
      stopAssistant()
      stopSaved()
      stopError()
    }
  }, [load, loadDay, onChanged])

  /** The entry is made by the first thing put in it, not by looking at a draft. */
  const ensureEntry = useCallback(() => {
    entry.current ??= diaryApi.create(draftDate).then(
      (made) => {
        onChanged()
        if (mounted.current) {
          setEntryId(made.id)
          setCreatedAt(made.created_at)
          navigate(`/diary/${made.id}`, {
            replace: true,
            state: location.state,
          })
        }
        return made.id
      },
      (reason) => {
        entry.current = null
        throw reason
      },
    )
    return entry.current
  }, [draftDate, location.state, navigate, onChanged])

  const markDirty = useCallback(() => {
    dirty.current = true
    void ensureEntry().then(
      (made) => dirty.current && pageSaver.markEditing(made),
      () => {},
    )
  }, [ensureEntry])

  const latest = useRef<JSONContent | null>(null)
  const saveContent = useCallback(
    (next: JSONContent) => {
      dirty.current = true
      latest.current = next
      setContent(next)
      const attempt = () =>
        void ensureEntry().then(
          (made) => {
            if (!latest.current) return
            pageSaver.queue(made, { content: latest.current })
            latest.current = null
            dirty.current = false
          },
          () => {
            setError(
              'Could not save. Your changes are kept and will be retried.',
            )
            window.setTimeout(attempt, 4000)
          },
        )
      attempt()
    },
    [ensureEntry],
  )

  const patch = (input: EntryPatch) => {
    setRatings((current) => ({ ...current, ...input }))
    patchesMade.current += 1
    // One at a time, so quick taps cannot arrive out of order.
    patches.current = patches.current
      .then(ensureEntry)
      .then((made) => diaryApi.patch(made, input))
      .then(
        () => {
          patchesDone.current += 1
          setError('')
          onChanged()
        },
        async (reason) => {
          patchesDone.current += 1
          if (entry.current) await load()
          else setRatings(UNRATED)
          setError(
            reason instanceof Error ? reason.message : 'Could not save that.',
          )
        },
      )
  }

  const choosePlace = async (place: string) => {
    if (!date) return
    await diaryApi.patch(await ensureEntry(), { place })
    setDay(await diaryApi.day(date, true))
  }

  const remove = async () => {
    if (!entryId) return
    try {
      await notesApi.remove(entryId)
      onChanged()
      onDeleted()
    } catch (reason) {
      setDeleting(false)
      setError(
        reason instanceof Error ? reason.message : 'Could not delete this.',
      )
    }
  }

  const openMention = useCallback(
    (node: SearchResult) =>
      node.type === 'page'
        ? navigate(`/notes/${node.id}`)
        : navigate('/calendar', { state: { openEventId: node.id } }),
    [navigate],
  )

  const alert = error && (
    <div className="notes-error" role="alert">
      {error}
    </div>
  )
  if (!date)
    return (
      <main className="notes-page diary-page">
        {alert || (
          <div className="notes-body-skeleton" aria-label="Loading entry">
            <div className="skeleton" />
            <div className="skeleton" />
            <div className="skeleton" />
          </div>
        )}
      </main>
    )

  const time = settings.time_format === '12h' ? 'h:mm a' : 'HH:mm'
  return (
    <main className="notes-page diary-page">
      {alert}
      <h1>{longDay(date)}</h1>
      <div className="diary-tools">
        <DictateButton onText={(text) => editorRef.current?.insertText(text)} />
        <button
          type="button"
          className="btn ghost"
          onClick={() => reflectWithAI(date, entryId)}
        >
          Reflect with AI
        </button>
        {entryId && (
          <div className="diary-meta">
            {createdAt && (
              <span className="notes-save-state">
                {format(parseISO(createdAt), time)}
              </span>
            )}
            <LiveStatus
              key={entryId}
              pageId={entryId}
              onContent={(next) => {
                if (
                  !dirty.current &&
                  !('content' in pageSaver.unsaved(entryId))
                )
                  showContent(next)
              }}
              onReconnect={() => void load()}
            />
            <IconButton
              label="Move entry to trash"
              size="md"
              onClick={() => setDeleting(true)}
              icon={
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 20 20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M3.5 5.5h13M8 5.5v-2h4v2M5 5.5l.7 11h8.6l.7-11" />
                </svg>
              }
            />
          </div>
        )}
      </div>
      <BlockEditor
        ref={editorRef}
        content={content}
        onChange={saveContent}
        onDirty={markDirty}
        onSearch={notesApi.search}
        onMentionClick={openMention}
        ariaLabel="Diary entry"
        startFocused={!id}
        placeholder="What is on your mind?"
        bulletStyle={settings.notes_bullet_style}
        numberedStyle={settings.notes_numbered_style}
      />
      <div className="diary-cards">
        <Card className="diary-ratings" animate={false}>
          <div className="cal-card-head">
            <h3>How it felt</h3>
          </div>
          {RATINGS.map((name) => {
            const { label, words } = SCALE[name]
            const value = ratings[name]
            return (
              <div className="diary-rating" key={name}>
                <div>
                  <span>{label}</span>
                  <small>{value ? words[value - 1] : '—'}</small>
                </div>
                <Segmented
                  ariaLabel={label}
                  options={STEPS}
                  value={value ? String(value) : null}
                  // Choosing the current value again clears it.
                  onChange={(step) =>
                    patch({
                      [name]: Number(step) === value ? null : Number(step),
                    })
                  }
                />
              </div>
            )
          })}
          <SleepField
            value={ratings.sleep_hours}
            onChange={(sleep_hours) => patch({ sleep_hours })}
          />
        </Card>
        {day && (
          <Observed
            day={day}
            onPlace={choosePlace}
            onDay={(next) =>
              setDay({ ...next, weather: next.weather ?? sameTown(day, next) })
            }
          />
        )}
      </div>
      <ConfirmDialog
        open={deleting}
        message="Move this entry to trash?"
        detail="Its ratings go with it. You can restore it from the trash in Notes for 30 days."
        confirmLabel="Move to trash"
        onConfirm={() => void remove()}
        onCancel={() => setDeleting(false)}
        danger={false}
      />
    </main>
  )
}
