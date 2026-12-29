import { useEffect, useState, type FormEvent } from 'react'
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
import { thumbnailUrl, uploadFile } from '../../lib/files'
import {
  fetchWardrobeCalendars,
  wardrobeRequest,
  type Garment,
  type Outfit,
  type Schedule,
  type WardrobeCalendar,
  type WardrobePreferences,
} from './api'
import { OutfitAssistant } from './OutfitAssistant'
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
  const [garmentDraft, setGarmentDraft] = useState<
    (Omit<Garment, 'id'> & { id?: string }) | null
  >(null)
  const [outfitDraft, setOutfitDraft] = useState<
    (Omit<Outfit, 'id'> & { id?: string }) | null
  >(null)
  const [photo, setPhoto] = useState<File | null>(null)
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
    setGarmentDraft(null)
    setOutfitDraft(null)
    setPhoto(null)
  }

  function saveGarment(event: FormEvent) {
    event.preventDefault()
    if (!garmentDraft) return
    if (!garmentDraft.category.trim()) {
      setError('Enter a category name')
      return
    }
    void act(async () => {
      const { id, ...data } = garmentDraft
      if (photo) {
        const uploaded = await uploadFile(photo)
        data.photo_file_id = uploaded.id
        setGarmentDraft({ ...garmentDraft, photo_file_id: uploaded.id })
        setPhoto(null)
      }
      await wardrobeRequest(
        `garments${id ? `/${id}` : ''}`,
        id ? 'PUT' : 'POST',
        data,
      )
      setGarmentDraft(null)
    })
  }

  function saveOutfit(event: FormEvent) {
    event.preventDefault()
    if (!outfitDraft) return
    void act(async () => {
      const { id, ...data } = outfitDraft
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
      setGarmentDraft({ ...emptyGarment, category: category || 'Tops' })
      setPhoto(null)
    } else setOutfitDraft({ name: '', notes: '', garment_ids: [] })
  }
  const filteredGarments = garments.filter(
    (item) =>
      item.archived === showArchived &&
      (!category || item.category === category) &&
      [item.name, item.brand, item.color, item.category]
        .join(' ')
        .toLowerCase()
        .includes(search.toLowerCase()),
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

  const thumbs = (ids: string[]) =>
    ids
      .map((id) => garments.find((value) => value.id === id))
      .filter((item): item is Garment => Boolean(item))
  const navigateTab = (next: Tab) => {
    setTab(next)
    if (isMobile) setNavOpen(false)
  }
  const navRow = (
    label: string,
    count: number,
    pressed: boolean,
    onClick: () => void,
    ariaLabel?: string,
  ) => (
    <button
      key={label}
      className="wardrobe-nav-row"
      aria-label={ariaLabel}
      aria-pressed={pressed}
      onClick={onClick}
    >
      <span>{label}</span>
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
            )}
            {navRow('Outfits', outfits.length, tab === 'outfits', () =>
              navigateTab('outfits'),
            )}
            {navRow('Schedule', schedule.length, tab === 'schedule', () =>
              navigateTab('schedule'),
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
                `Category: ${name}`,
              ),
            )}
          </nav>
          <div className="wardrobe-sidebar-list wardrobe-sidebar-foot">
            {navRow(
              'Archived',
              garments.filter((item) => item.archived).length,
              tab === 'clothes' && showArchived,
              () => browseCategory('', true),
              'Archived',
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
        <div className="wardrobe-content">
          {error && (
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
                  garments={garments}
                  onSaved={load}
                />
              )}

              {tab === 'clothes' && garmentDraft && (
                <form className="cal-card wardrobe-form" onSubmit={saveGarment}>
                  <div className="cal-card-head">
                    <h3>{garmentDraft.id ? 'Edit garment' : 'New garment'}</h3>
                    <button
                      type="button"
                      className="cal-card-close"
                      aria-label="Close"
                      onClick={() => {
                        setGarmentDraft(null)
                        setPhoto(null)
                      }}
                    >
                      <CloseIcon />
                    </button>
                  </div>
                  <fieldset disabled={busy}>
                    <div className="wardrobe-fields">
                      <label className="cal-field">
                        <span>Name</span>
                        <input
                          required
                          maxLength={255}
                          value={garmentDraft.name}
                          onChange={(e) =>
                            setGarmentDraft({
                              ...garmentDraft,
                              name: e.target.value,
                            })
                          }
                        />
                      </label>
                      <Field label="Category">
                        <Dropdown
                          ariaLabel="Category"
                          options={[
                            ...categoryNames.map((value) => ({
                              value,
                              label: value,
                            })),
                            { value: '__custom__', label: '+ New category…' },
                          ]}
                          value={
                            categoryNames.includes(garmentDraft.category)
                              ? garmentDraft.category
                              : '__custom__'
                          }
                          onChange={(value) =>
                            setGarmentDraft({
                              ...garmentDraft,
                              category: value === '__custom__' ? '' : value,
                            })
                          }
                        />
                      </Field>
                      {!categoryNames.includes(garmentDraft.category) && (
                        <label className="cal-field">
                          <span>Custom category</span>
                          <input
                            required
                            maxLength={100}
                            value={garmentDraft.category}
                            onChange={(event) =>
                              setGarmentDraft({
                                ...garmentDraft,
                                category: event.target.value,
                              })
                            }
                            placeholder="Swimwear"
                          />
                        </label>
                      )}
                    </div>
                    <div className="wardrobe-fields">
                      {(['brand', 'size', 'color'] as const).map((field) => (
                        <label className="cal-field" key={field}>
                          <span>{field}</span>
                          <input
                            maxLength={field === 'size' ? 50 : 100}
                            value={garmentDraft[field]}
                            onChange={(e) =>
                              setGarmentDraft({
                                ...garmentDraft,
                                [field]: e.target.value,
                              })
                            }
                          />
                        </label>
                      ))}
                    </div>
                    <label className="cal-field">
                      <span>Notes</span>
                      <textarea
                        maxLength={10000}
                        value={garmentDraft.notes}
                        onChange={(e) =>
                          setGarmentDraft({
                            ...garmentDraft,
                            notes: e.target.value,
                          })
                        }
                      />
                    </label>
                    <div className="wardrobe-photo-edit">
                      {garmentDraft.photo_file_id && !photo && (
                        <img
                          src={thumbnailUrl(garmentDraft.photo_file_id)}
                          alt={garmentDraft.name || 'Garment photo'}
                        />
                      )}
                      <label className="wardrobe-file">
                        <input
                          type="file"
                          accept="image/*"
                          aria-label="Photo"
                          onChange={(e) =>
                            setPhoto(e.target.files?.[0] ?? null)
                          }
                        />
                        <span>
                          {photo
                            ? photo.name
                            : garmentDraft.photo_file_id
                              ? 'Replace photo'
                              : 'Add photo'}
                        </span>
                      </label>
                      {garmentDraft.photo_file_id && !photo && (
                        <button
                          type="button"
                          className="wardrobe-link"
                          onClick={() =>
                            setGarmentDraft({
                              ...garmentDraft,
                              photo_file_id: null,
                            })
                          }
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    <label className="wardrobe-check">
                      <input
                        type="checkbox"
                        checked={garmentDraft.archived}
                        onChange={(e) =>
                          setGarmentDraft({
                            ...garmentDraft,
                            archived: e.target.checked,
                          })
                        }
                      />
                      Archived
                    </label>
                    <div className="cal-card-actions wardrobe-form-actions">
                      {garmentDraft.id && (
                        <button
                          type="button"
                          className="danger"
                          onClick={() =>
                            setRemove({
                              path: `garments/${garmentDraft.id}`,
                              title: `Delete ${garmentDraft.name}?`,
                              detail:
                                'Remove it from outfits first, or archive it instead.',
                            })
                          }
                        >
                          Delete
                        </button>
                      )}
                      <button className="primary" type="submit">
                        {busy ? 'Saving…' : 'Save garment'}
                      </button>
                    </div>
                  </fieldset>
                </form>
              )}

              {tab === 'outfits' && outfitDraft && (
                <form className="cal-card wardrobe-form" onSubmit={saveOutfit}>
                  <div className="cal-card-head">
                    <h3>{outfitDraft.id ? 'Edit outfit' : 'New outfit'}</h3>
                    <button
                      type="button"
                      className="cal-card-close"
                      aria-label="Close"
                      onClick={() => setOutfitDraft(null)}
                    >
                      <CloseIcon />
                    </button>
                  </div>
                  <fieldset disabled={busy}>
                    <label className="cal-field">
                      <span>Name</span>
                      <input
                        required
                        maxLength={255}
                        value={outfitDraft.name}
                        onChange={(e) =>
                          setOutfitDraft({
                            ...outfitDraft,
                            name: e.target.value,
                          })
                        }
                      />
                    </label>
                    <label className="cal-field">
                      <span>Notes</span>
                      <textarea
                        maxLength={10000}
                        value={outfitDraft.notes}
                        onChange={(e) =>
                          setOutfitDraft({
                            ...outfitDraft,
                            notes: e.target.value,
                          })
                        }
                      />
                    </label>
                    <fieldset className="wardrobe-selection">
                      <legend>Garments</legend>
                      <div className="wardrobe-pick-grid">
                        {garments
                          .filter(
                            (item) =>
                              !item.archived ||
                              outfitDraft.garment_ids.includes(item.id),
                          )
                          .map((item) => (
                            <label className="wardrobe-pick" key={item.id}>
                              <input
                                type="checkbox"
                                checked={outfitDraft.garment_ids.includes(
                                  item.id,
                                )}
                                onChange={(e) =>
                                  setOutfitDraft({
                                    ...outfitDraft,
                                    garment_ids: e.target.checked
                                      ? [...outfitDraft.garment_ids, item.id]
                                      : outfitDraft.garment_ids.filter(
                                          (id) => id !== item.id,
                                        ),
                                  })
                                }
                              />
                              {item.photo_file_id ? (
                                <img
                                  loading="lazy"
                                  decoding="async"
                                  src={thumbnailUrl(item.photo_file_id)}
                                  alt=""
                                />
                              ) : (
                                <span
                                  className="wardrobe-pick-blank"
                                  aria-hidden="true"
                                />
                              )}
                              <span>{item.name}</span>
                            </label>
                          ))}
                      </div>
                      {!garments.some((item) => !item.archived) && (
                        <p className="wardrobe-muted">No clothes yet.</p>
                      )}
                    </fieldset>
                    <div className="cal-card-actions wardrobe-form-actions">
                      {outfitDraft.id && (
                        <button
                          type="button"
                          className="danger"
                          onClick={() =>
                            setRemove({
                              path: `outfits/${outfitDraft.id}`,
                              title: `Delete ${outfitDraft.name}?`,
                              detail:
                                'Calendar events are kept; only the outfit link is removed.',
                            })
                          }
                        >
                          Delete
                        </button>
                      )}
                      <button
                        className="primary"
                        type="submit"
                        disabled={!outfitDraft.garment_ids.length}
                      >
                        {busy ? 'Saving…' : 'Save outfit'}
                      </button>
                    </div>
                  </fieldset>
                </form>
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
                        aria-label={`Edit ${item.name}`}
                        onClick={() => {
                          setGarmentDraft({ ...item })
                          setPhoto(null)
                        }}
                      >
                        {item.photo_file_id ? (
                          <img
                            loading="lazy"
                            decoding="async"
                            className="wardrobe-photo"
                            src={thumbnailUrl(item.photo_file_id)}
                            alt={item.name}
                          />
                        ) : (
                          <span
                            className="wardrobe-photo wardrobe-placeholder"
                            aria-hidden="true"
                          >
                            <svg
                              width="36"
                              height="36"
                              viewBox="0 0 20 20"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1"
                            >
                              <path d="M7 3 3 5 1 9l4 2v6h10v-6l4-2-2-4-4-2c0 3-6 3-6 0Z" />
                            </svg>
                          </span>
                        )}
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
                        <div className="wardrobe-outfit-strip">
                          {thumbs(item.garment_ids).map((garment) =>
                            garment.photo_file_id ? (
                              <img
                                key={garment.id}
                                loading="lazy"
                                decoding="async"
                                src={thumbnailUrl(garment.photo_file_id)}
                                alt={garment.name}
                                title={garment.name}
                              />
                            ) : (
                              <span key={garment.id} title={garment.name}>
                                {garment.name.slice(0, 1)}
                              </span>
                            ),
                          )}
                        </div>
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
                              onClick={() =>
                                setOutfitDraft({
                                  ...item,
                                  garment_ids: [...item.garment_ids],
                                })
                              }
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
                      garments={garments}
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
      <ConfirmDialog
        open={remove !== null && !busy}
        message={remove?.title ?? ''}
        detail={remove?.detail}
        onCancel={() => setRemove(null)}
        onConfirm={() => {
          if (remove) {
            const path = remove.path
            setRemove(null)
            if (!path.startsWith('schedule/')) {
              setGarmentDraft(null)
              setOutfitDraft(null)
            }
            void act(async () => {
              await wardrobeRequest(path, 'DELETE')
            })
          }
        }}
      />
    </div>
  )
}
