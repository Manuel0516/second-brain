import { useRef, useState, type FormEvent } from 'react'
import { CloseIcon } from '../../components/CloseIcon'
import type { Garment, Outfit } from './api'
import { matchesSearch } from './garments'
import { GarmentPhoto, PhotoField } from './photos'

export type OutfitDraft = Omit<Outfit, 'id'> & { id?: string }

/** Create or edit an outfit. `garments` arrive in the order they should be shown. */
export function OutfitBuilder({
  draft,
  onChange,
  garments,
  photo,
  onPhoto,
  busy,
  onSubmit,
  onDelete,
  onClose,
}: {
  draft: OutfitDraft
  onChange: (draft: OutfitDraft) => void
  garments: Garment[]
  photo: File | null
  onPhoto: (file: File | null) => void
  busy: boolean
  onSubmit: (event: FormEvent) => void
  onDelete: () => void
  onClose: () => void
}) {
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const gridRef = useRef<HTMLDivElement>(null)
  function filter(nextCategory: string, nextSearch: string) {
    setCategory(nextCategory)
    setSearch(nextSearch)
    if (gridRef.current) gridRef.current.scrollTop = 0
  }
  const isChosen = (item: Garment) => draft.garment_ids.includes(item.id)
  const available = garments.filter((item) => !item.archived || isChosen(item))
  const categories = [...new Set(available.map((item) => item.category))]
  const shown = available.filter(
    (item) =>
      (!category || item.category === category) && matchesSearch(item, search),
  )
  const chosen = available.filter(isChosen)
  const toggle = (item: Garment) =>
    onChange({
      ...draft,
      garment_ids: isChosen(item)
        ? draft.garment_ids.filter((id) => id !== item.id)
        : [...draft.garment_ids, item.id],
    })

  return (
    <form className="cal-card wardrobe-form" onSubmit={onSubmit}>
      <div className="cal-card-head">
        <h3>{draft.id ? 'Edit outfit' : 'New outfit'}</h3>
        <button
          type="button"
          className="cal-card-close"
          aria-label="Close"
          onClick={onClose}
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
            value={draft.name}
            onChange={(event) =>
              onChange({ ...draft, name: event.target.value })
            }
          />
        </label>
        <fieldset className="wardrobe-selection">
          <legend>Garments · {chosen.length} selected</legend>
          <input
            type="search"
            className="input"
            aria-label="Search garments"
            placeholder="Search by name, brand or color"
            value={search}
            onChange={(event) => filter(category, event.target.value)}
            onKeyDown={(event) => {
              // Enter would save the outfit half-way through picking.
              if (event.key === 'Enter') event.preventDefault()
            }}
          />
          <div
            className="calendar-chips wardrobe-pick-filters"
            role="group"
            aria-label="Filter by category"
          >
            {['', ...categories].map((name) => (
              <button
                type="button"
                key={name}
                className={`calendar-chip ${category === name ? 'active' : ''}`}
                aria-pressed={category === name}
                onClick={() => filter(name, search)}
              >
                {name || 'All'}
              </button>
            ))}
          </div>
          <div className="wardrobe-outfit-strip wardrobe-chosen">
            {chosen.map((item) => (
              <button
                type="button"
                key={item.id}
                aria-label={`Remove ${item.name}`}
                title={`Remove ${item.name}`}
                onClick={() => toggle(item)}
              >
                <GarmentPhoto garment={item} alt="" />
                <span className="wardrobe-pick-mark">
                  <CloseIcon size={10} />
                </span>
              </button>
            ))}
            {!chosen.length && (
              <p className="wardrobe-muted">Tap clothes to add them.</p>
            )}
          </div>
          <div className="wardrobe-pick-grid" ref={gridRef}>
            {shown.map((item) => (
              <label className="wardrobe-pick" key={item.id}>
                <input
                  type="checkbox"
                  checked={isChosen(item)}
                  onChange={() => toggle(item)}
                />
                <GarmentPhoto garment={item} alt="" />
                <span className="wardrobe-pick-name">{item.name}</span>
              </label>
            ))}
          </div>
          {!shown.length && (
            <p className="wardrobe-muted">
              {available.length ? 'No matching garments' : 'No clothes yet.'}
            </p>
          )}
        </fieldset>
        <PhotoField
          label="Outfit photo"
          fileId={draft.photo_file_id}
          file={photo}
          onFile={onPhoto}
          onRemove={() => onChange({ ...draft, photo_file_id: null })}
        />
        <label className="cal-field">
          <span>Notes</span>
          <textarea
            maxLength={10000}
            value={draft.notes}
            onChange={(event) =>
              onChange({ ...draft, notes: event.target.value })
            }
          />
        </label>
        <div className="cal-card-actions wardrobe-form-actions">
          {draft.id && (
            <button type="button" className="danger" onClick={onDelete}>
              Delete
            </button>
          )}
          <button
            className="primary"
            type="submit"
            disabled={!draft.garment_ids.length}
          >
            {busy ? 'Saving…' : 'Save outfit'}
          </button>
        </div>
      </fieldset>
    </form>
  )
}
