import { thumbnailUrl } from '../../lib/files'
import type { Garment } from './api'

/** The garment's photo, or a shirt outline when it has none. */
export function GarmentPhoto({
  garment,
  className = '',
  alt = garment.name,
}: {
  garment: Garment
  className?: string
  alt?: string
}) {
  return garment.photo_file_id ? (
    <img
      loading="lazy"
      decoding="async"
      className={className}
      src={thumbnailUrl(garment.photo_file_id)}
      alt={alt}
    />
  ) : (
    <span
      className={`${className} wardrobe-placeholder`.trim()}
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
  )
}

/** Add, replace or remove the one photo of a garment or outfit. */
export function PhotoField({
  label,
  fileId,
  file,
  onFile,
  onRemove,
}: {
  label: string
  fileId: string | null
  /** Chosen but not uploaded yet. */
  file: File | null
  onFile: (file: File | null) => void
  onRemove: () => void
}) {
  return (
    <div className="wardrobe-photo-edit">
      {fileId && !file && <img src={thumbnailUrl(fileId)} alt="" />}
      <label className="wardrobe-file">
        <input
          type="file"
          accept="image/*"
          aria-label={label}
          onChange={(event) => onFile(event.target.files?.[0] ?? null)}
        />
        <span>
          {file
            ? file.name
            : `${fileId ? 'Replace' : 'Add'} ${label.toLowerCase()}`}
        </span>
      </label>
      {(fileId || file) && (
        <button
          type="button"
          className="wardrobe-link"
          onClick={() => (file ? onFile(null) : onRemove())}
        >
          Remove
        </button>
      )}
    </div>
  )
}
