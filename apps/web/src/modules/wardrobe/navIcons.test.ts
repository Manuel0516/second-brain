import { expect, it } from 'vitest'
import { categoryIcon } from './navIcons'

it.each([
  // The built-in categories
  ['Tops', 'top'],
  ['Bottoms', 'bottoms'],
  ['Dresses', 'dress'],
  ['Outerwear', 'coat'],
  ['Shoes', 'shoes'],
  ['Accessories', 'bag'],
  ['Activewear', 'active'],
  ['Other', 'other'],
  // Names with more than one word to go by
  ['Dress shoes', 'shoes'],
  ['Dress shirts', 'top'],
  ['Swim shorts', 'swimwear'],
  ['Winter boots', 'boots'],
  ['Sport socks', 'socks'],
  ['T-shirts', 'top'],
  ['Undershirts', 'top'],
  ['Sweatshirts', 'sweater'],
  ['Sweatpants', 'bottoms'],
  ['Tracksuits', 'active'],
  ['Overshirts', 'coat'],
  // Spanish
  ['Camisetas', 'top'],
  ['Pantalones', 'bottoms'],
  ['Jerséis', 'sweater'],
  ['Ropa interior', 'underwear'],
  ['Zapatillas', 'shoes'],
  // Only whole words or their start count: no top in laptop, no hat in that
  ['Laptop sleeves', undefined],
  ['That one', undefined],
  ['Kimonos', undefined],
])('%s gets the %s icon', (name, icon) => {
  expect(categoryIcon(name)).toBe(icon)
})
