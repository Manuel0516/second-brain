import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, test, vi } from 'vitest'
import { apiCall } from '../../lib/api'
import { GoalsView } from './GoalsView'

vi.mock('../../lib/api', async (original) => ({
  ...(await original<typeof import('../../lib/api')>()),
  apiCall: vi.fn(),
}))
vi.mock('../../context/SettingsContext', () => ({
  useSettings: () => ({ settings: { fitness_weight_unit: 'kg' } }),
}))

const goal = (id: string, title: string, category: string, more = {}) => ({
  id,
  title,
  category,
  note: '',
  target_date: null,
  achieved_on: null,
  fitness_goal_id: null,
  ...more,
})
const mocked = vi.mocked(apiCall)
let refuse = false
beforeEach(() => {
  refuse = false
  mocked.mockReset()
  mocked.mockImplementation(async (_url, init) => {
    if (refuse) return Response.json({ detail: 'Try later' }, { status: 500 })
    if (init?.method === 'GET')
      return Response.json({
        goals: [
          goal('sv', 'Learn Swedish', 'Languages'),
          goal('kg', 'Reach 60 kg', 'Fitness', { fitness_goal_id: 'w' }),
          goal('old', 'Run 10 km', 'Fitness', { achieved_on: '2026-05-01' }),
        ],
        fitness_goals: [
          {
            id: 'w',
            label: 'Weight',
            unit: 'kg',
            is_body_metric: true,
            current: 64.5,
            target: 60,
          },
        ],
      })
    if (init?.method === 'DELETE') return new Response(null, { status: 204 })
    const body = JSON.parse(String(init?.body))
    return Response.json(goal('nas', 'Build a NAS', 'Homelab', body))
  })
})
const open = () =>
  render(
    <MemoryRouter>
      <GoalsView />
    </MemoryRouter>,
  )
const lastWrite = () => {
  const [url, init] = mocked.mock.calls.at(-1)!
  return [init?.method, url, init?.body && JSON.parse(String(init.body))]
}

test('goals are grouped by category, with live fitness progress', async () => {
  open()
  expect(await screen.findByText('Learn Swedish')).toBeInTheDocument()
  expect(screen.getByText('64.5 kg now · 4.5 kg to go')).toBeInTheDocument()
  expect(
    screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent),
  ).toEqual(['Fitness', 'Languages'])
  expect(screen.getByText('Achieved (1)').parentElement).toHaveTextContent(
    'Run 10 km',
  )
})

test('a goal needs only a title', async () => {
  open()
  await screen.findByText('Learn Swedish')
  fireEvent.click(screen.getByRole('button', { name: 'New goal' }))
  fireEvent.change(screen.getByLabelText('Goal'), {
    target: { value: 'Build a NAS' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByText('Build a NAS')).toBeInTheDocument()
  expect(lastWrite()).toEqual([
    'POST',
    '/api/goals',
    {
      title: 'Build a NAS',
      category: 'Life',
      note: '',
      target_date: null,
      fitness_goal_id: null,
    },
  ])
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

test('checking off is undone when it cannot be saved', async () => {
  open()
  const box = await screen.findByLabelText('Achieved: Learn Swedish')
  refuse = true
  fireEvent.click(box)
  expect(box).not.toBeInTheDocument()
  expect(screen.getByText('Achieved (2)')).toBeInTheDocument()
  expect(await screen.findByText('Achieved (1)')).toBeInTheDocument()
  expect(screen.getByRole('alert')).toHaveTextContent('Try later')
})

test('deleting asks first', async () => {
  open()
  fireEvent.click(await screen.findByText('Learn Swedish'))
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
  expect(screen.getByText('Delete this goal?')).toBeInTheDocument()
  expect(mocked).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
  await waitFor(() =>
    expect(screen.queryByText('Learn Swedish')).not.toBeInTheDocument(),
  )
  expect(lastWrite()).toEqual(['DELETE', '/api/goals/sv', undefined])
})
