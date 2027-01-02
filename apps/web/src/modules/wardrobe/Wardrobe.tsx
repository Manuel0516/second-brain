import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { AppRail } from '../../components/AppRail'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { SidebarShell } from '../../components/SidebarShell'
import { IconButton } from '../../components/IconButton'
import { Field } from '../../components/Field'
import { Dropdown } from '../../components/Dropdown'
import { Segmented } from '../../components/Segmented'
import { useSettings } from '../../context/SettingsContext'
import { apiCache } from '../../lib/api'
import { uploadFile } from '../../lib/files'
import {
  fetchWardrobeCalendars,
  wardrobeRequest,
  type Garment,
  type Outfit,
  type Schedule,
  type WardrobeCalendar,
  type WardrobePreferences,
} from './api'
import {
  GarmentDetails,
  GarmentDialog,
  GarmentForm,
  type GarmentDraft,
} from './GarmentDialog'
import { inCategoryOrder, matchesSearch } from './garments'
import { NavIcon } from './NavIcon'
import type { IconName } from './navIcons'
import { OutfitAssistant } from './OutfitAssistant'
import { OutfitBuilder, type OutfitDraft } from './OutfitBuilder'
import { OutfitPreview } from './OutfitPreview'
import { GarmentPhoto } from './photos'
import './wardrobe.css'
import { CloseIcon } from '../../components/CloseIcon'

type Tab = 'clothes' | 'outfits' | 'schedule'
const tabs: Tab[] = ['clothes', 'outfits', 'schedule']
const emptyGarment: Omit<Garment, 'id'> = {
  name: '',
  category: 'Tops',
  brand: '',
  size: '',
  color: '',
  notes: '',
  archived: false,
  photo_file_id: null,
}
const categories = [
  'Tops',
  'Bottoms',
  'Dresses',
  'Outerwear',
  'Shoes',
  'Accessories',
  'Activewear',
  'Other',
]

interface WardrobeData {
  preferences: WardrobePreferences | null
  garments: Garment[]
  outfits: Outfit[]
  schedule: Schedule[]
  calendars: WardrobeCalendar[]
}
const EMPTY: WardrobeData = {
  preferences: null,
  garments: [],
  outfits: [],
  schedule: [],
  calendars: [],
}

async function fetchWardrobe(): Promise<WardrobeData> {
  const [garments, outfits, schedule, calendars, preferences] =
    await Promise.all([
      wardrobeRequest<Garment[]>('garments'),
      wardrobeRequest<Outfit[]>('outfits'),
      wardrobeRequest<Schedule[]>('schedule'),
      fetchWardrobeCalendars(),
      wardrobeRequest<WardrobePreferences>('preferences'),
    ])
  return {
    preferences,
    garments,
    outfits,
    schedule,
    calendars: calendars.filter(
      (item) => item.source === 'local' && item.effective_role === 'owner',
    ),
  }
}

export function Wardrobe() {
  const navigate = useNavigate()
  const { settings } = useSettings()
  const [params, setParams] = useSearchParams()
  const tab: Tab = tabs.includes(params.get('tab') as Tab)
    ? (params.get('tab') as Tab)
    : 'clothes'
  // What was here last time shows at once; the fresh answer replaces it.
  const [data, setData] = useState(
    () => (apiCache.get('wardrobe') as WardrobeData | undefined) ?? EMPTY,
  )
  const { preferences, garments, outfits, schedule, calendars } = data
  const [loading, setLoading] = useState(data === EMPTY)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [showArchived, setShowArchived] = useState(false)
  const [garmentDraft, setGarmentDraft] = useState<GarmentDraft | null>(null)
  const [garmentPhoto, setGarmentPhoto] = useState<File | null>(null)
  const [outfitDraft, setOutfitDraft] = useState<OutfitDraft | null>(null)
  const [details, setDetails] = useState<Garment | null>(null)
  // The outfit form opens at the top of the page, which may be scrolled far down.
  const contentRef = useRef<HTMLDivElement>(null)
  const outfitForm = outfitDraft && (outfitDraft.id ?? 'new')
  useEffect(() => {
    if (outfitForm && contentRef.current) contentRef.current.scrollTop = 0
  }, [outfitForm])
  const [outfitPhoto, setOutfitPhoto] = useState<File | null>(null)
  const [remove, setRemove] = useState<{
    path: string
    title: string
    detail?: string
  } | null>(null)
  const [isMobile, setIsMobile] = useState(() => window.innerWidth <= 800)
  const [navOpen, setNavOpen] = useState(() => window.innerWidth > 800)
  useEffect(() => {
    const resize = () => {
      const mobile = window.innerWidth <= 800
      if (mobile !== isMobile) {
        setIsMobile(mobile)
        setNavOpen(!mobile)
      }
    }
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [isMobile])
  const [outfitId, setOutfitId] = useState('')
  const [calendarId, setCalendarId] = useState('')
  const [date, setDate] = useState(() =>
    new Intl.DateTimeFormat('sv-SE', { timeZone: settings.timezone }).format(
      new Date(),
    ),
  )

  async function load() {
    const next = await fetchWardrobe()
    apiCache.set('wardrobe', next)
    setData(next)
  }

  useEffect(() => {
    let active = true
    fetchWardrobe()
      .then((next) => {
        if (!active) return
        apiCache.set('wardrobe', next)
        setData(next)
      })
      .catch((err) => {
        if (active)
          setError(
            err instanceof Error ? err.message : 'Could not load wardrobe',
          )
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  async function act(action: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await action()
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save changes')
    } finally {
      setBusy(false)
    }
  }

  function setTab(next: Tab) {
    setParams(next === 'clothes' ? {} : { tab: next })
    setSearch('')
    setOutfitDraft(null)
    setOutfitPhoto(null)
  }

  function editGarment(draft: GarmentDraft) {
    setError('')
    setDetails(null)
    setGarmentPhoto(null)
    setGarmentDraft(draft)
  }
  function closeGarment() {
    setError('')
    setDetails(null)
    setGarmentDraft(null)
  }

  /** Uploads a newly chosen photo, kept in the draft so a retry does not repeat it. */
  async function withPhoto<T extends { photo_file_id: string | null }>(
    draft: T,
    setDraft: (draft: T) => void,
    photo: File | null,
    setPhoto: (photo: File | null) => void,
  ): Promise<T> {
    if (!photo) return draft
    const next = { ...draft, photo_file_id: (await uploadFile(photo)).id }
    setDraft(next)
    setPhoto(null)
    return next
  }

  function saveGarment(event: FormEvent) {
    event.preventDefault()
    if (!garmentDraft) return
    if (!garmentDraft.category.trim()) {
      setError('Enter a category name')
      return
    }
    void act(async () => {
      const { id, ...data } = await withPhoto(
        garmentDraft,
        setGarmentDraft,
        garmentPhoto,
        setGarmentPhoto,
      )
      await wardrobeRequest(
        `garments${id ? `/${id}` : ''}`,
        id ? 'PUT' : 'POST',
        data,
      )
      closeGarment()
    })
  }

  function saveOutfit(event: FormEvent) {
    event.preventDefault()
    if (!outfitDraft) return
    void act(async () => {
      const { id, ...data } = await withPhoto(
        outfitDraft,
        setOutfitDraft,
        outfitPhoto,
        setOutfitPhoto,
      )
      await wardrobeRequest(
        `outfits${id ? `/${id}` : ''}`,
        id ? 'PUT' : 'POST',
        data,
      )
      setOutfitDraft(null)
    })
  }

  const categoryNames = Array.from(
    new Set([
      ...(preferences?.categories ?? categories),
      ...garments.map((item) => item.category),
    ]),
  ).sort()
  function browseCategory(next: string, archived = false) {
    setTab('clothes')
    setCategory(next)
    setShowArchived(archived)
    if (isMobile) setNavOpen(false)
  }
  function openEditor() {
    if (tab === 'clothes') {
      editGarment({ ...emptyGarment, category: category || 'Tops' })
      return
    }
    setOutfitPhoto(null)
    setOutfitDraft({
      name: '',
      notes: '',
      garment_ids: [],
      photo_file_id: null,
    })
  }
  const filteredGarments = garments.filter(
    (item) =>
      item.archived === showArchived &&
      (!category || item.category === category) &&
      matchesSearch(item, search),
  )
  const filteredOutfits = outfits.filter((item) =>
    `${item.name} ${item.notes}`.toLowerCase().includes(search.toLowerCase()),
  )
  const selectedCalendar =
    (calendars.some((item) => item.id === calendarId) ? calendarId : '') ||
    (calendars.some((item) => item.id === preferences?.default_calendar_id)
      ? preferences?.default_calendar_id
      : '') ||
    calendars.find((item) => item.id === settings.default_calendar_id)?.id ||
    calendars[0]?.id ||
    ''
  const selectedOutfit =
    (outfits.some((item) => item.id === outfitId) ? outfitId : '') ||
    outfits[0]?.id ||
    ''

  const orderedGarments = inCategoryOrder(
    garments,
    preferences?.categories ?? categories,
  )
  const navigateTab = (next: Tab) => {
    setTab(next)
    if (isMobile) setNavOpen(false)
  }
  const navRow = (
    label: string,
    count: number,
    pressed: boolean,
    onClick: () => void,
    /** A view has its own icon; a category gets one from its name. */
    view?: IconName,
  ) => (
    <button
      key={label}
      className="wardrobe-nav-row"
      aria-label={view ? undefined : `Category: ${label}`}
      aria-pressed={pressed}
      onClick={onClick}
    >
      <NavIcon view={view} category={label} />
      <span className="wardrobe-nav-label">{label}</span>
      <span className="wardrobe-nav-count">{count}</span>
    </button>
  )

  return (
    <div className="wardrobe-page">
      {(!isMobile || navOpen) && (
        <AppRail
          active="wardrobe"
          onNavigate={(route) => {
            if (isMobile) setNavOpen(false)
            navigate(route)
          }}
        />
      )}
      <SidebarShell
        title="Wardrobe"
        open={navOpen}
        ariaLabel="Wardrobe navigation"
        actions={
          <IconButton
            icon={<CloseIcon size={16} />}
            label="Close navigation"
            onClick={() => setNavOpen(false)}
            className="sidebar-close"
          />
        }
      >
        <div className="wardrobe-sidebar-content" inert={!navOpen}>
          <nav aria-label="Collections" className="wardrobe-sidebar-list">
            {navRow(
              'All clothes',
              garments.filter((item) => !item.archived).length,
              tab === 'clothes' && !showArchived && !category,
              () => browseCategory(''),
              'clothes',
            )}
            {navRow(
              'Outfits',
              outfits.length,
              tab === 'outfits',
              () => navigateTab('outfits'),
              'outfits',
            )}
            {navRow(
              'Schedule',
              schedule.length,
              tab === 'schedule',
              () => navigateTab('schedule'),
              'schedule',
            )}
          </nav>
          <div className="wardrobe-section-label">Categories</div>
          <nav
            aria-label="Garment categories"
            className="wardrobe-sidebar-list"
          >
            {categoryNames.map((name) =>
              navRow(
                name,
                garments.filter(
                  (item) => !item.archived && item.category === name,
                ).length,
                tab === 'clothes' && !showArchived && category === name,
                () => browseCategory(name),
              ),
            )}
          </nav>
          <div className="wardrobe-sidebar-list wardrobe-sidebar-foot">
            {navRow(
              'Archived',
              garments.filter((item) => item.archived).length,
              tab === 'clothes' && showArchived,
              () => browseCategory('', true),
              'archived',
            )}
          </div>
        </div>
      </SidebarShell>
      {navOpen && isMobile && (
        <div
          className="sidebar-backdrop"
          role="presentation"
          onClick={() => setNavOpen(false)}
        />
      )}
      <main className="wardrobe-main">
        <header className="module-topbar">
          <div className="module-topbar-row">
            <div className="module-topbar-nav">
              <button
                className="module-topbar-nav-btn"
                aria-label={navOpen ? 'Hide navigation' : 'Show navigation'}
                aria-pressed={navOpen}
                onClick={() => setNavOpen(!navOpen)}
              >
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
                  <rect x="2.5" y="3.5" width="15" height="13" rx="2" />
                  <path d="M7.5 3.5v13" />
                </svg>
              </button>
              <h2 className="module-topbar-title">Wardrobe</h2>
              <span className="module-topbar-sub">
                {garments.filter((item) => !item.archived).length} pieces ·
                {outfits.length} outfits
              </span>
            </div>
            <div className="module-tabs">
              <Segmented
                value={tab}
                options={tabs}
                onChange={setTab}
                labels={{
                  clothes: 'Clothes',
                  outfits: 'Outfits',
                  schedule: 'Schedule',
                }}
                ariaLabel="Wardrobe view"
              />
            </div>
            <div className="module-topbar-actions">
              {tab === 'schedule' ? (
                <Link className="btn" to="/calendar">
                  Open calendar
                </Link>
              ) : (
                <button
                  className="btn primary"
                  disabled={busy || loading}
                  onClick={openEditor}
                >
                  <svg
                    width="13"
                    height="13"
                    viewBox="0 0 20 20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    aria-hidden="true"
                  >
                    <path d="M10 4v12M4 10h12" />
                  </svg>
                  {tab === 'clothes' ? 'Add garment' : 'New outfit'}
                </button>
              )}
            </div>
          </div>
        </header>
        <div className="wardrobe-content" ref={contentRef}>
          {error && !garmentDraft && (
            <div className="wardrobe-error" role="alert">
              <span>{error}</span>
              <button disabled={busy} onClick={() => void act(async () => {})}>
                Retry
              </button>
            </div>
          )}
          {loading ? (
            <p className="wardrobe-muted" role="status">
              Loading…
            </p>
          ) : (
            <>
              {tab !== 'schedule' && (
                <label className="wardrobe-search">
                  <span className="wardrobe-visually-hidden">Search {tab}</span>
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={
                      tab === 'outfits'
                        ? 'Search outfits'
                        : `Search ${showArchived ? 'archived' : (category || 'clothes').toLowerCase()}`
                    }
                  />
                </label>
              )}
              {tab === 'outfits' && preferences?.ai_outfits_enabled && (
                <OutfitAssistant
                  mode="outfits"
                  date={date}
                  onDateChange={setDate}
                  calendarId={selectedCalendar}
                  timezone={settings.timezone}
                  garments={orderedGarments}
                  onOpenGarment={setDetails}
                  onSaved={load}
                />
              )}

              {tab === 'outfits' && outfitDraft && (
                <OutfitBuilder
                  key={outfitForm}
                  draft={outfitDraft}
                  onChange={setOutfitDraft}
                  garments={orderedGarments}
                  photo={outfitPhoto}
                  onPhoto={setOutfitPhoto}
                  busy={busy}
                  onSubmit={saveOutfit}
                  onClose={() => {
                    setOutfitDraft(null)
                    setOutfitPhoto(null)
                  }}
                  onDelete={() =>
                    setRemove({
                      path: `outfits/${outfitDraft.id}`,
                      title: `Delete ${outfitDraft.name}?`,
                      detail:
                        'Calendar events are kept; only the outfit link is removed.',
                    })
                  }
                />
              )}

              {tab === 'clothes' && (
                <>
                  <div className="wardrobe-grid">
                    {filteredGarments.map((item) => (
                      <button
                        type="button"
                        className="wardrobe-tile"
                        key={item.id}
                        disabled={busy}
                        aria-label={`${item.name} details`}
                        onClick={() => setDetails(item)}
                      >
                        <GarmentPhoto
                          garment={item}
                          className="wardrobe-photo"
                        />
                        <span className="wardrobe-tile-name">{item.name}</span>
                        <span className="wardrobe-tile-meta">
                          {[item.brand, item.color]
                            .filter(Boolean)
                            .join(' · ') || item.category}
                        </span>
                      </button>
                    ))}
                  </div>
                  {!filteredGarments.length && (
                    <p className="wardrobe-muted wardrobe-empty">
                      {garments.length
                        ? 'No matching garments'
                        : 'No clothes yet'}
                    </p>
                  )}
                </>
              )}

              {tab === 'outfits' && (
                <>
                  <div className="wardrobe-grid wardrobe-outfit-grid">
                    {filteredOutfits.map((item) => (
                      <article
                        className="wardrobe-outfit"
                        key={item.id}
                        id={`outfit-${item.id}`}
                        data-selected={params.get('outfit') === item.id}
                      >
                        <OutfitPreview
                          outfit={item}
                          garments={orderedGarments.filter((garment) =>
                            item.garment_ids.includes(garment.id),
                          )}
                          onOpen={setDetails}
                        />
                        <div className="wardrobe-outfit-row">
                          <div>
                            <h3>{item.name}</h3>
                            <p className="wardrobe-tile-meta">
                              {item.garment_ids.length} pieces
                            </p>
                          </div>
                          <div className="cal-card-actions">
                            <button
                              disabled={busy}
                              className="ghost"
                              onClick={() => {
                                setOutfitDraft(item)
                                setOutfitPhoto(null)
                              }}
                            >
                              Edit
                            </button>
                            <button
                              className="ghost"
                              onClick={() => {
                                setOutfitId(item.id)
                                setTab('schedule')
                              }}
                            >
                              Schedule
                            </button>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                  {!filteredOutfits.length && (
                    <p className="wardrobe-muted wardrobe-empty">
                      {outfits.length
                        ? 'No matching outfits'
                        : 'No outfits yet'}
                    </p>
                  )}
                </>
              )}

              {tab === 'schedule' && (
                <div className="wardrobe-schedule">
                  <form
                    className="cal-card wardrobe-form wardrobe-schedule-form"
                    onSubmit={(event) => {
                      event.preventDefault()
                      void act(async () => {
                        await wardrobeRequest('schedule', 'POST', {
                          outfit_id: selectedOutfit,
                          calendar_id: selectedCalendar,
                          date,
                          timezone: settings.timezone,
                        })
                      })
                    }}
                  >
                    <fieldset disabled={busy}>
                      <div className="wardrobe-fields">
                        <Field label="Outfit">
                          <Dropdown
                            ariaLabel="Outfit"
                            options={outfits.map((item) => ({
                              value: item.id,
                              label: item.name,
                            }))}
                            value={selectedOutfit}
                            onChange={setOutfitId}
                            placeholder="No outfits yet"
                          />
                        </Field>
                        <label className="cal-field">
                          <span>Date</span>
                          <input
                            required
                            type="date"
                            value={date}
                            onChange={(e) => setDate(e.target.value)}
                          />
                        </label>
                        <Field label="Calendar">
                          <Dropdown
                            ariaLabel="Calendar"
                            options={calendars.map((item) => ({
                              value: item.id,
                              label: item.name,
                            }))}
                            value={selectedCalendar}
                            onChange={setCalendarId}
                            placeholder="No local calendar"
                          />
                        </Field>
                      </div>
                      <div className="cal-card-actions wardrobe-form-actions">
                        <button
                          type="submit"
                          className="primary"
                          disabled={!outfits.length || !calendars.length}
                        >
                          {busy ? 'Saving…' : 'Add to calendar'}
                        </button>
                      </div>
                    </fieldset>
                  </form>
                  {preferences?.weather_planning_enabled && (
                    <OutfitAssistant
                      embedded
                      mode="weather"
                      date={date}
                      onDateChange={setDate}
                      calendarId={selectedCalendar}
                      timezone={settings.timezone}
                      garments={orderedGarments}
                      onOpenGarment={setDetails}
                      onSaved={load}
                    />
                  )}
                  <div className="wardrobe-section-label">Planned</div>
                  {!schedule.length && (
                    <p className="wardrobe-muted">Nothing planned</p>
                  )}
                  <ul className="wardrobe-plans">
                    {schedule.map((item) => (
                      <li className="wardrobe-plan" key={item.event_id}>
                        <time>
                          {new Intl.DateTimeFormat(undefined, {
                            weekday: 'short',
                            day: 'numeric',
                            month: 'short',
                            timeZone: item.timezone,
                          }).format(
                            new Date(
                              item.start_at.endsWith('Z') ||
                                /[+-]\d{2}:\d{2}$/.test(item.start_at)
                                ? item.start_at
                                : `${item.start_at}Z`,
                            ),
                          )}
                        </time>
                        <Link
                          to={`/wardrobe?tab=outfits&outfit=${item.outfit_id}`}
                        >
                          {item.title}
                        </Link>
                        <IconButton
                          icon=<CloseIcon />
                          label={`Remove ${item.title}`}
                          disabled={busy}
                          onClick={() =>
                            setRemove({
                              path: `schedule/${item.event_id}`,
                              title: 'Remove scheduled outfit?',
                              detail: 'The calendar event and outfit are kept.',
                            })
                          }
                        />
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>
      </main>
      {garmentDraft ? (
        <GarmentDialog
          title={garmentDraft.id ? 'Edit garment' : 'New garment'}
          paused={remove !== null}
          onClose={closeGarment}
        >
          <GarmentForm
            draft={garmentDraft}
            onChange={setGarmentDraft}
            categories={categoryNames}
            photo={garmentPhoto}
            onPhoto={setGarmentPhoto}
            busy={busy}
            error={error}
            onSubmit={saveGarment}
            onDelete={() =>
              setRemove({
                path: `garments/${garmentDraft.id}`,
                title: `Delete ${garmentDraft.name}?`,
                detail: 'Remove it from outfits first, or archive it instead.',
              })
            }
          />
        </GarmentDialog>
      ) : (
        details && (
          <GarmentDialog
            title={details.name}
            closeOnBackdrop
            onClose={() => setDetails(null)}
          >
            <GarmentDetails
              garment={details}
              onEdit={() => editGarment(details)}
            />
          </GarmentDialog>
        )
      )}
      <ConfirmDialog
        open={remove !== null && !busy}
        message={remove?.title ?? ''}
        detail={remove?.detail}
        onCancel={() => setRemove(null)}
        onConfirm={() => {
          if (remove) {
            const path = remove.path
            setRemove(null)
            void act(async () => {
              await wardrobeRequest(path, 'DELETE')
              if (path.startsWith('garments/')) setGarmentDraft(null)
              if (path.startsWith('outfits/')) setOutfitDraft(null)
            })
          }
        }}
      />
    </div>
  )
}
