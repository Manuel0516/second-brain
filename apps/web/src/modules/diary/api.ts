import { format, parseISO, subHours } from 'date-fns'
import type { JSONContent } from '@tiptap/react'
import { apiCall, apiErrorMessage } from '../../lib/api'

export const RATINGS = ['mood', 'energy', 'focus', 'stress'] as const
export type Rating = (typeof RATINGS)[number]

export interface EntrySummary {
  id: string
  /** The day it is about. */
  date: string
  created_at: string
  mood: number | null
  energy: number | null
  focus: number | null
  stress: number | null
  sleep_hours: number | null
  excerpt: string
}

export interface Observations {
  events: {
    title: string
    icon: string | null
    start_at: string
    end_at: string
    all_day: boolean
  }[]
  busy_hours: number
  workouts: string[]
  training_sets: number
  meals_logged: number
  calories: number | null
  protein_g: number | null
  water_units: number | null
  veg_fruit_units: number | null
  outfits: { id: string; name: string; garments: string[] }[]
}

export interface Weather {
  /** The town it was found for; empty on days stored before that was kept. */
  place: string
  min_c: number
  max_c: number
  rain_mm: number
  daylight_hours: number
  sunshine_hours: number
}

export interface DiaryEntry extends EntrySummary {
  content: JSONContent
}

export interface DiaryDay {
  date: string
  observations: Observations
  weather: Weather | null
  /** Where the user was, if not in their usual city. */
  place: string | null
  weather_city: string
}

export interface Finding {
  outcome: Rating
  factor: string
  lag_days: number
  text: string
  strength: number
  days: number
  high_average: number
  high_days: number
  low_average: number
  low_days: number
}

export interface Patterns {
  recorded_days: number
  needed_days: number
  tested: number
  findings: Finding[]
  note: string
}

export type EntryPatch = Partial<
  Pick<EntrySummary, 'mood' | 'energy' | 'focus' | 'stress' | 'sleep_hours'>
> & { place?: string }

async function json<T>(response: Response): Promise<T> {
  if (!response.ok)
    throw new Error(
      await apiErrorMessage(response, 'The diary could not be reached.'),
    )
  return response.json() as Promise<T>
}

const send = (method: string, body: unknown, keepalive = false) => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
  keepalive,
})

/** An entry is a page with ratings: its text and trash go through `notesApi`. */
export const diaryApi = {
  list: (from: string, to: string) =>
    apiCall(`/api/diary?from_date=${from}&to_date=${to}`).then(
      json<EntrySummary[]>,
    ),
  entry: (id: string) => apiCall(`/api/diary/${id}`).then(json<DiaryEntry>),
  create: (date: string) =>
    apiCall('/api/diary', send('POST', { date }, true)).then(json<DiaryEntry>),
  patch: (id: string, input: EntryPatch) =>
    apiCall(`/api/diary/${id}`, send('PATCH', input, true)).then(
      json<DiaryEntry>,
    ),
  day: (date: string, weather = false) =>
    apiCall(`/api/diary/day/${date}${weather ? '?weather=true' : ''}`).then(
      json<DiaryDay>,
    ),
  setOutfit: (date: string, outfit_id: string | null) =>
    apiCall(`/api/diary/day/${date}/outfit`, send('PUT', { outfit_id })).then(
      json<DiaryDay>,
    ),
  patterns: () => apiCall('/api/diary/patterns').then(json<Patterns>),
}

export const isoDay = (date: Date) => format(date, 'yyyy-MM-dd')

/** Until 04:00 you are still writing about the day that just ended. */
export const diaryToday = () => isoDay(subHours(new Date(), 4))

export const longDay = (day: string) => format(parseISO(day), 'EEEE, d MMMM')
