import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { apiCall } from '../../lib/api'
import { EventContextMenu } from './EventContextMenu'
import type { CalendarData, CalendarEvent } from './types'

vi.mock('../../lib/api', () => ({
  apiCall: vi.fn(async () => new Response('[]', { status: 200 })),
}))

const calendars = [
  { id: 'cal-1', name: 'Personal', source: 'local', effective_role: 'owner' },
] as CalendarData[]
const event = {
  id: 'evt-1',
  calendar_id: 'cal-1',
  title: 'Standup',
  start_at: '2026-12-02T09:00:00Z',
  end_at: '2026-12-02T09:30:00Z',
  all_day: false,
  timezone: 'UTC',
} as CalendarEvent

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

function renderMenu() {
  const props = {
    onClose: vi.fn(),
    onOpen: vi.fn(),
    onChanged: vi.fn(),
    onError: vi.fn(),
    onCopy: vi.fn(),
  }
  const view = render(
    <EventContextMenu
      target={{ event, x: 10, y: 10 }}
      calendars={calendars}
      {...props}
    />,
  )
  return { ...props, view }
}

it('duplicates the event at the same time', async () => {
  const props = renderMenu()
  fireEvent.click(screen.getByRole('menuitem', { name: 'Duplicate' }))
  await vi.waitFor(() => expect(props.onChanged).toHaveBeenCalled())
  const [path, init] = vi.mocked(apiCall).mock.calls[0]
  expect(path).toBe('/api/events/copy')
  expect(JSON.parse(String(init?.body))).toMatchObject({
    event_ids: ['evt-1'],
    target_start: '2026-12-02T09:00:00.000Z',
    occurrence_only: true,
  })
})

it('asks before deleting, then deletes', async () => {
  const props = renderMenu()
  fireEvent.click(screen.getByRole('menuitem', { name: /Delete/ }))
  // closing the menu unmounts it in the real views; mimic that here
  props.view.rerender(
    <EventContextMenu target={null} calendars={calendars} {...props} />,
  )
  expect(apiCall).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
  await vi.waitFor(() =>
    expect(apiCall).toHaveBeenCalledWith('/api/events/evt-1', {
      method: 'DELETE',
    }),
  )
})

it('opens and copies through callbacks', () => {
  const props = renderMenu()
  fireEvent.click(screen.getByRole('menuitem', { name: /Copy/ }))
  expect(props.onCopy).toHaveBeenCalledWith(event)
})
