import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'
import { EmojiPicker } from './EmojiPicker'

const open = () => {
  const onChange = vi.fn()
  render(<EmojiPicker icon="" onChange={onChange} presets={['📅']} />)
  fireEvent.click(screen.getByRole('button', { name: 'Choose icon' }))
  return {
    onChange,
    search: screen.getByRole('textbox', { name: 'Search emojis' }),
  }
}

beforeEach(() => {
  document.body.innerHTML = ''
})

// Lookups by text: role queries over 1,800 buttons take seconds in jsdom.
test('finds an emoji by name and picks the first result with Enter', async () => {
  const { onChange, search } = open()
  expect(screen.getByRole('button', { name: '📅' })).toBeInTheDocument()
  fireEvent.change(search, { target: { value: 'coffee' } })
  await screen.findByText('☕')
  fireEvent.keyDown(search, { key: 'Enter' })
  expect(onChange).toHaveBeenCalledWith('☕')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

test('plain words are never saved as an icon, pasted glyphs can be', async () => {
  const { onChange, search } = open()
  await screen.findByText('😀')
  fireEvent.change(search, { target: { value: 'qwxyz' } })
  await screen.findByText('No emoji found')
  fireEvent.keyDown(search, { key: 'Enter' })
  expect(onChange).not.toHaveBeenCalled()
  fireEvent.change(search, { target: { value: '\uf015' } })
  fireEvent.click(await screen.findByText('\uf015'))
  expect(onChange).toHaveBeenCalledWith('\uf015')
})

test('Escape closes the picker without reaching a surrounding dialog', () => {
  const outer = vi.fn()
  window.addEventListener('keydown', outer)
  render(
    // React bubbles through the popover's portal, native events do not.
    <div role="presentation" onKeyDown={outer}>
      <EmojiPicker icon="" onChange={vi.fn()} presets={[]} />
    </div>,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Choose icon' }))
  fireEvent.keyDown(screen.getByRole('textbox', { name: 'Search emojis' }), {
    key: 'Escape',
  })
  window.removeEventListener('keydown', outer)
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(outer).not.toHaveBeenCalled()
})
