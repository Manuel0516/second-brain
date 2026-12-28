import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { apiCall } from '../../lib/api'
import { onAskAssistant } from '../../lib/assistant'
import { Diary } from './Diary'
import { PatternsView } from './PatternsView'

vi.mock('../../lib/api', async (original) => ({
  ...(await original<typeof import('../../lib/api')>()),
  apiCall: vi.fn(),
}))
vi.mock('../../context/SettingsContext', () => ({
  useSettings: () => ({
    settings: {
      time_format: '24h',
      week_start: 'monday',
      favorite_text_colors: [],
      favorite_highlight_colors: [],
      favorite_block_colors: [],
    },
  }),
}))
vi.mock('../../components/AppRail', () => ({ AppRail: () => null }))
vi.mock('../notes/NoteCollaboration', () => ({
  useNoteCollaboration: () => ({ presence: 1 }),
}))

const entry = (id: string, date: string, excerpt = '') => ({
  id,
  date,
  created_at: `${date}T20:15:00Z`,
  mood: null,
  energy: null,
  focus: null,
  stress: null,
  sleep_hours: null,
  excerpt,
  content: { type: 'doc', content: [] },
})
const SUIT = { id: 'suit', name: 'Suit', garments: ['Blue jacket'] }
const day = (outfits: object[] = []) => ({
  date: '2026-03-10',
  weather: null,
  place: null as string | null,
  weather_city: '',
  observations: {
    events: [],
    busy_hours: 0,
    workouts: ['Legs'],
    training_sets: 12,
    meals_logged: 0,
    calories: null,
    protein_g: null,
    water_units: null,
    veg_fruit_units: null,
    outfits,
  },
})
const FINDING = {
  outcome: 'focus',
  factor: 'training_sets',
  lag_days: 2,
  text: 'Focus tends to be lower two days after you trained more.',
  strength: -0.5,
  days: 40,
  high_average: 2.5,
  high_days: 20,
  low_average: 3.9,
  low_days: 20,
}
const mocked = vi.mocked(apiCall)
const writes = () =>
  mocked.mock.calls
    .filter(([, init]) => (init?.method ?? 'GET') !== 'GET')
    .map(([url, init]) => [init?.method, url, init?.body])

let made: ReturnType<typeof entry>[]
beforeEach(() => {
  window.matchMedia ??= vi.fn(() => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as never
  made = [
    entry('b', '2026-03-10', 'Evening thoughts'),
    entry('a', '2026-03-10', 'Morning thoughts'),
    entry('z', '2025-12-31', 'Last year'),
  ]
  mocked.mockReset()
  mocked.mockImplementation(async (url, init) => {
    const path = String(url)
    if (path === '/api/wardrobe/outfits') return Response.json([SUIT])
    if (path.endsWith('/outfit')) return Response.json(day([SUIT]))
    if (path.startsWith('/api/diary/day/')) return Response.json(day())
    if (path === '/api/diary' && init?.method === 'POST') {
      made = [entry('new-id', '2026-03-10'), ...made]
      return Response.json(made[0])
    }
    if (path.startsWith('/api/diary?')) return Response.json(made)
    return Response.json(made.find((item) => path.endsWith(item.id)) ?? made[0])
  })
})
afterEach(() => vi.restoreAllMocks())

const open = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/diary/:view?" element={<Diary />} />
      </Routes>
    </MemoryRouter>,
  )
const group = (name: string) => screen.getByRole('radiogroup', { name })

test('the sidebar organizes by day and month and never lists entries', async () => {
  open('/diary/2026-03-10')
  expect(await screen.findByText('Evening thoughts')).toBeInTheDocument()
  expect(screen.getByText('Morning thoughts')).toBeInTheDocument()
  expect(screen.queryByText('Last year')).not.toBeInTheDocument()

  const nav = within(screen.getByRole('navigation', { name: 'Diary' }))
  expect(nav.queryByText(/thoughts/)).not.toBeInTheDocument()
  expect(
    nav.getByRole('button', { name: '10 March, has entries' }),
  ).toHaveAttribute('aria-current', 'date')
  expect(nav.getByRole('button', { name: /^March\s*2$/ })).toBeInTheDocument()

  fireEvent.click(nav.getByText('2025'))
  fireEvent.click(nav.getByText('December'))
  expect(await screen.findByText('Last year')).toBeInTheDocument()
  expect(screen.queryByText('Evening thoughts')).not.toBeInTheDocument()
})

test('a new entry is made by the first tap, once, and not by opening it', async () => {
  open('/diary/2026-03-10')
  await screen.findByText('Evening thoughts')
  fireEvent.click(screen.getByRole('button', { name: 'New entry' }))
  expect(await screen.findByText('Legs · 12 sets')).toBeInTheDocument()
  expect(writes()).toEqual([])

  fireEvent.click(within(group('Energy')).getByText('2'))
  fireEvent.click(within(group('Mood')).getByText('4'))
  fireEvent.click(within(group('Mood')).getByText('4'))
  await waitFor(() => expect(writes()).toHaveLength(4))
  expect(writes()).toEqual([
    ['POST', '/api/diary', '{"date":"2026-03-10"}'],
    ['PATCH', '/api/diary/new-id', '{"energy":2}'],
    ['PATCH', '/api/diary/new-id', '{"mood":4}'],
    ['PATCH', '/api/diary/new-id', '{"mood":null}'],
  ])
  const sleep = screen.getByRole('textbox', { name: /Slept last night/ })
  fireEvent.change(sleep, { target: { value: '7,5' } })
  fireEvent.blur(sleep)
  await waitFor(() => expect(writes()).toHaveLength(5))
  expect(writes()[4][2]).toBe('{"sleep_hours":7.5}')
})

test('the outfit of the day is chosen on the entry', async () => {
  open('/diary/a')
  fireEvent.click(
    await screen.findByRole('button', { name: 'Outfit of the day' }),
  )
  fireEvent.click(await screen.findByText('Suit'))
  expect(await screen.findByText('Blue jacket')).toBeInTheDocument()
  expect(writes()).toEqual([
    ['PUT', '/api/diary/day/2026-03-10/outfit', '{"outfit_id":"suit"}'],
  ])
})

test('reflecting with AI tells the assistant which one', async () => {
  const asked = vi.fn()
  const stop = onAskAssistant(asked)
  open('/diary/a')
  fireEvent.click(
    await screen.findByRole('button', { name: 'Reflect with AI' }),
  )
  expect(asked.mock.calls[0][0]).toMatch(/2026-03-10.*my entry a\./)
  stop()
})

test('a draft opened by its address keeps its editor when it is saved', async () => {
  open('/diary/new')
  const text = await screen.findByLabelText('Diary entry')
  fireEvent.click(within(group('Mood')).getByRole('radio', { name: '4' }))
  await waitFor(() => expect(writes()).toHaveLength(2))
  await waitFor(() => expect(mocked).toHaveBeenCalledWith('/api/diary/new-id'))
  expect(screen.getByLabelText('Diary entry')).toBe(text)
})

test('the place of a day is saved and its weather shown', async () => {
  const base = mocked.getMockImplementation()!
  let place: string | null = null
  mocked.mockImplementation(async (url, init) => {
    const path = String(url)
    if (init?.method === 'PATCH') {
      const input = JSON.parse(String(init.body))
      if (input.place === 'Xqz')
        return Response.json({ detail: 'Place not found.' }, { status: 422 })
      place = input.place
    }
    if (path.startsWith('/api/diary/day/'))
      return Response.json({
        ...day(),
        place,
        weather_city: 'Lund',
        weather: {
          place: `${place ?? 'Lund'}, Sweden`,
          min_c: 1,
          max_c: 5,
          rain_mm: 0,
          daylight_hours: 6,
          sunshine_hours: 2,
        },
      })
    return base(url, init)
  })
  open('/diary/a')
  expect(await screen.findByText(/^Lund, Sweden · 1–5 °C/)).toBeInTheDocument()
  const type = (value: string) => {
    const field = screen.getByLabelText('Where you were')
    expect(field).toHaveAttribute('placeholder', 'Lund')
    fireEvent.change(field, { target: { value } })
    fireEvent.blur(field)
  }
  expect(screen.queryByLabelText('Where you were')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Change where you were' }))
  type('Xqz')
  expect(await screen.findByRole('alert')).toHaveTextContent('Place not found')
  type('Visby')
  expect(await screen.findByText(/^Visby, Sweden/)).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(writes().at(-1)).toEqual([
    'PATCH',
    '/api/diary/a',
    JSON.stringify({ place: 'Visby' }),
  ])
})

test('entries saved elsewhere appear when coming back', async () => {
  open('/diary')
  await screen.findByText('Evening thoughts')
  made = [entry('gpt', '2026-03-11', 'Told to ChatGPT'), ...made]
  fireEvent(document, new Event('visibilitychange'))
  expect(await screen.findByText('Told to ChatGPT')).toBeInTheDocument()
})

test('dictating writes into the entry without the assistant', async () => {
  let recognition: {
    onresult: (event: object) => void
    onerror: (event: object) => void
    onend: () => void
  }
  // jsdom has no layout, which scrolling to the caret asks for.
  Range.prototype.getClientRects = () => [new DOMRect()] as never
  Range.prototype.getBoundingClientRect = () => new DOMRect()
  const start = vi.fn()
  const stop = vi.fn()
  vi.stubGlobal(
    'webkitSpeechRecognition',
    class {
      constructor() {
        // eslint-disable-next-line @typescript-eslint/no-this-alias
        recognition = this as never
      }
      start = start
      stop = stop
    },
  )
  const asked = vi.fn()
  const off = onAskAssistant(asked)
  const say = (transcript: string, isFinal: boolean) =>
    act(() =>
      recognition.onresult({
        resultIndex: 0,
        results: [Object.assign([{ transcript }], { isFinal })],
      }),
    )
  open('/diary/new')
  fireEvent.click(await screen.findByRole('button', { name: 'Dictate' }))
  say('today was', false)
  expect(screen.getByRole('status')).toHaveTextContent('today was')
  expect(writes()).toEqual([])
  say('today was good', true)
  say('I walked', true)
  const text = screen.getByLabelText('Diary entry')
  expect(text).toHaveTextContent('today was good I walked')
  // A pause ends the browser's session; dictation carries on.
  act(() => recognition.onend())
  expect(start).toHaveBeenCalledTimes(2)
  act(() => recognition.onerror({ error: 'network' }))
  expect(screen.getByRole('alert')).toHaveTextContent('could not turn speech')
  expect(screen.getByRole('button', { name: 'Dictate' })).toBeInTheDocument()
  await waitFor(() => expect(writes()[0][0]).toBe('POST'))
  expect(asked).not.toHaveBeenCalled()
  off()
  vi.unstubAllGlobals()
})

test('patterns say how many days are missing, then show what was found', async () => {
  const base = { needed_days: 21, note: 'Associations, not causes.' }
  mocked.mockImplementation(async () =>
    Response.json({ ...base, recorded_days: 5, tested: 0, findings: [] }),
  )
  const { unmount } = render(<PatternsView entries={[]} />)
  expect(await screen.findByText('5 / 21')).toBeInTheDocument()
  unmount()

  mocked.mockImplementation(async () =>
    Response.json({
      ...base,
      recorded_days: 40,
      tested: 84,
      findings: [FINDING, { ...FINDING, factor: 'wore:Suit', text: 'Suit up' }],
    }),
  )
  render(<PatternsView entries={[]} />)
  expect(await screen.findByText(FINDING.text)).toBeInTheDocument()
  expect(screen.getByText(/20 days you wore it, 3\.9/)).toBeInTheDocument()
  expect(screen.getByText(/84 combinations checked/)).toBeInTheDocument()
})
