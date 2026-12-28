import { fireEvent, render, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { PageTitle } from './PageTitle'

const setup = (title: string) => {
  const props = {
    readOnly: false,
    onChange: vi.fn(),
    onEnter: vi.fn(),
    onArrowDown: vi.fn(),
  }
  const view = render(<PageTitle title={title} {...props} />)
  const input = screen.getByRole<HTMLTextAreaElement>('textbox', {
    name: 'Page title',
  })
  return {
    ...props,
    input,
    serverSays: (next: string) =>
      view.rerender(<PageTitle title={next} {...props} />),
  }
}

test('a save response never rewrites the title being typed', () => {
  const { input, serverSays } = setup('Old')
  fireEvent.focus(input)
  fireEvent.change(input, { target: { value: 'Hello ' } })
  serverSays('Hello')
  expect(input).toHaveValue('Hello ')
  fireEvent.change(input, { target: { value: '' } })
  serverSays('Untitled')
  expect(input).toHaveValue('')
  fireEvent.blur(input)
  serverSays('Renamed elsewhere')
  expect(input).toHaveValue('Renamed elsewhere')
})

test('an untitled page is empty, with "Untitled" only as a hint', () => {
  const { input } = setup('Untitled')
  expect(input).toHaveValue('')
  expect(input).toHaveAttribute('placeholder', 'Untitled')
})

test('Enter sends what follows the caret to the body', () => {
  const { input, onChange, onEnter } = setup('Plans for spring')
  fireEvent.focus(input)
  input.setSelectionRange(5, 5)
  fireEvent.keyDown(input, { key: 'Enter' })
  expect(onChange).toHaveBeenCalledWith('Plans')
  expect(onEnter).toHaveBeenCalledWith('for spring')
})
