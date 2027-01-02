import type { Garment } from './api'

/** Every typed word has to appear somewhere, so "blue shirt" finds a blue Linen shirt. */
export function matchesSearch(garment: Garment, search: string) {
  const text = [garment.name, garment.brand, garment.color, garment.category]
    .join(' ')
    .toLowerCase()
  return search
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word))
}

/** Tops, bottoms, shoes…: the order of the category list in Settings. */
export function inCategoryOrder(garments: Garment[], categories: string[]) {
  const position = (garment: Garment) => {
    const index = categories.indexOf(garment.category)
    return index < 0 ? categories.length : index
  }
  return [...garments].sort((a, b) => position(a) - position(b))
}
