import { useEffect, useId, useRef, type FormEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { CloseIcon } from '../../components/CloseIcon'
import { Dropdown } from '../../components/Dropdown'
import { Field } from '../../components/Field'
import { useDialogFocus } from '../../components/useDialogFocus'
import type { Garment } from './api'
import { GarmentPhoto, PhotoField } from './photos'

export type GarmentDraft = Omit<Garment, 'id'> & { id?: string }

/** The garment popup; holds either GarmentDetails or GarmentForm. */
export function GarmentDialog({
  title,
  paused = false,
  closeOnBackdrop = false,
  onClose,
  children,
}: {
  title: string
  /** A confirmation is open on top and handles the keyboard. */
  paused?: boolean
  closeOnBackdrop?: boolean
  onClose: () => void
  children: ReactNode
}) {
  const titleId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  useDialogFocus({ open: !paused, dialogRef, onEscape: onClose })
  // From details to form the pressed Edit button is gone: stay in the popup.
  useEffect(() => {
    closeRef.current?.focus()
    if (dialogRef.current) dialogRef.current.scrollTop = 0
  }, [title])

  return createPortal(
    <div
      className="scope-prompt"
      role="presentation"
      onClick={(event) => {
        if (closeOnBackdrop && event.target === event.currentTarget) onClose()
      }}
    >
      <div
        className="scope-card wardrobe-details"
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="cal-card-head">
          <h3 id={titleId}>{title}</h3>
          <button
            type="button"
            className="cal-card-close"
            aria-label="Close"
            ref={closeRef}
            onClick={onClose}
          >
            <CloseIcon />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}

export function GarmentDetails({
  garment,
  onEdit,
}: {
  garment: Garment
  onEdit: () => void
}) {
  const details = [
    ['Category', garment.category],
    ['Brand', garment.brand],
    ['Size', garment.size],
    ['Color', garment.color],
    ['Notes', garment.notes],
    ['Status', garment.archived ? 'Archived' : ''],
  ].filter(([, value]) => value)

  return (
    <>
      <GarmentPhoto garment={garment} className="wardrobe-details-photo" />
      <dl>
        {details.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <button type="button" className="btn primary" onClick={onEdit}>
        Edit
      </button>
    </>
  )
}

export function GarmentForm({
  draft,
  onChange,
  categories,
  photo,
  onPhoto,
  busy,
  error,
  onSubmit,
  onDelete,
}: {
  draft: GarmentDraft
  onChange: (draft: GarmentDraft) => void
  categories: string[]
  photo: File | null
  onPhoto: (file: File | null) => void
  busy: boolean
  error: string
  onSubmit: (event: FormEvent) => void
  onDelete: () => void
}) {
  const set = (patch: Partial<GarmentDraft>) => onChange({ ...draft, ...patch })
  const isCustom = !categories.includes(draft.category)

  return (
    <form className="wardrobe-form" onSubmit={onSubmit}>
      <fieldset disabled={busy}>
        <div className="wardrobe-fields">
          <label className="cal-field">
            <span>Name</span>
            <input
              required
              maxLength={255}
              value={draft.name}
              onChange={(event) => set({ name: event.target.value })}
            />
          </label>
          <Field label="Category">
            <Dropdown
              ariaLabel="Category"
              options={[
                ...categories.map((value) => ({ value, label: value })),
                { value: '__custom__', label: '+ New category…' },
              ]}
              value={isCustom ? '__custom__' : draft.category}
              onChange={(value) =>
                set({ category: value === '__custom__' ? '' : value })
              }
            />
          </Field>
          {isCustom && (
            <label className="cal-field">
              <span>Custom category</span>
              <input
                required
                maxLength={100}
                value={draft.category}
                onChange={(event) => set({ category: event.target.value })}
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
                value={draft[field]}
                onChange={(event) => set({ [field]: event.target.value })}
              />
            </label>
          ))}
        </div>
        <label className="cal-field">
          <span>Notes</span>
          <textarea
            maxLength={10000}
            value={draft.notes}
            onChange={(event) => set({ notes: event.target.value })}
          />
        </label>
        <PhotoField
          label="Photo"
          fileId={draft.photo_file_id}
          file={photo}
          onFile={onPhoto}
          onRemove={() => set({ photo_file_id: null })}
        />
        <label className="wardrobe-check">
          <input
            type="checkbox"
            checked={draft.archived}
            onChange={(event) => set({ archived: event.target.checked })}
          />
          Archived
        </label>
        {error && (
          <p className="wardrobe-error" role="alert">
            {error}
          </p>
        )}
        <div className="wardrobe-details-actions">
          {draft.id && (
            <button type="button" className="btn danger" onClick={onDelete}>
              Delete
            </button>
          )}
          <button className="btn primary" type="submit">
            {busy ? 'Saving…' : 'Save garment'}
          </button>
        </div>
      </fieldset>
    </form>
  )
}
