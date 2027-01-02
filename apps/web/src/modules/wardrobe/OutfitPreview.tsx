import { thumbnailUrl } from '../../lib/files'
import type { Garment, Outfit } from './api'
import { GarmentPhoto } from './photos'

interface PiecesProps {
  garments: Garment[]
  onOpen: (garment: Garment) => void
}

function Pieces({
  garments,
  onOpen,
  className,
}: PiecesProps & { className: string }) {
  return (
    <div className={className} data-count={garments.length}>
      {garments.map((garment) => (
        <button
          type="button"
          key={garment.id}
          aria-label={`${garment.name} details`}
          title={garment.name}
          onClick={() => onOpen(garment)}
        >
          <GarmentPhoto garment={garment} />
        </button>
      ))}
    </div>
  )
}

/** The full-outfit photo with its pieces below, or the pieces alone, large. */
export function OutfitPreview({
  outfit,
  ...pieces
}: PiecesProps & { outfit: Pick<Outfit, 'name' | 'photo_file_id'> }) {
  if (!outfit.photo_file_id)
    return <Pieces className="wardrobe-outfit-pieces" {...pieces} />
  return (
    <>
      <img
        loading="lazy"
        decoding="async"
        className="wardrobe-outfit-photo"
        src={thumbnailUrl(outfit.photo_file_id)}
        alt={outfit.name}
      />
      <Pieces className="wardrobe-outfit-strip" {...pieces} />
    </>
  )
}
