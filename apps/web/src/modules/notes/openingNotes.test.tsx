import { render, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { BlockEditor } from './editor/BlockEditor'

vi.mock('../../context/SettingsContext', () => ({
  useSettings: () => ({
    settings: {
      favorite_text_colors: [],
      favorite_highlight_colors: [],
      favorite_block_colors: [],
    },
  }),
}))

test('opening and closing a note saves nothing', async () => {
  const onChange = vi.fn()
  const onDirty = vi.fn()
  const { unmount } = render(
    <BlockEditor
      content={{
        type: 'doc',
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: 'Body' }] },
        ],
      }}
      onChange={onChange}
      onDirty={onDirty}
      debounceMs={0}
    />,
  )
  await screen.findByText('Body')
  await new Promise((resolve) => setTimeout(resolve, 50))
  unmount()
  expect(onDirty).not.toHaveBeenCalled()
  expect(onChange).not.toHaveBeenCalled()
})
