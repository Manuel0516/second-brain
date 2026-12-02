import { expect, it } from 'vitest'
import { parseDecimal, toDisplayWeight } from './units'

it('accepts dot or comma decimal weights', () => {
  expect(parseDecimal('22.5')).toBe(22.5)
  expect(parseDecimal('22,5')).toBe(22.5)
  expect(parseDecimal(' 1.25 ')).toBe(1.25)
  expect(parseDecimal('')).toBeNull()
  expect(parseDecimal('abc')).toBeNull()
  expect(parseDecimal('-3')).toBeNull()
})

it('keeps two decimals when displaying', () => {
  expect(toDisplayWeight(1.25, 'kg')).toBe(1.25)
})
