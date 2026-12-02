import type { UserSettings } from '../../context/SettingsContext'

const KG_PER_LB = 0.45359237

export type WeightUnit = UserSettings['fitness_weight_unit']

/** Storage is always kg — convert only at the display/input boundary. */
export function toDisplayWeight(kg: number, unit: WeightUnit): number {
  const value = unit === 'lb' ? kg / KG_PER_LB : kg
  return Math.round(value * 100) / 100
}

export function fromDisplayWeight(value: number, unit: WeightUnit): number {
  return unit === 'lb' ? value * KG_PER_LB : value
}

/** Parse a weight typed with either a dot or a comma ("22.5" / "22,5").
 * Returns null for empty or non-numeric input. */
export function parseDecimal(value: string): number | null {
  const trimmed = value.trim().replace(',', '.')
  if (!trimmed) return null
  const parsed = Number(trimmed)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null
}
