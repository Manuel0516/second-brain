import { apiCall, apiErrorMessage } from '../../lib/api'

export interface LifeGoal {
  id: string
  title: string
  category: string
  note: string
  target_date: string | null
  achieved_on: string | null
  fitness_goal_id: string | null
}

export interface FitnessProgress {
  id: string
  label: string
  unit: 'kg' | 'reps'
  is_body_metric: boolean
  current: number | null
  target: number
}

export type GoalInput = Omit<LifeGoal, 'id' | 'achieved_on'>

async function send<T>(path: string, method: string, body?: unknown) {
  const response = await apiCall(`/api/goals${path}`, {
    method,
    ...(body !== undefined && {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  })
  if (!response.ok)
    throw new Error(
      await apiErrorMessage(response, 'Your goals could not be reached.'),
    )
  return (response.status === 204 ? undefined : await response.json()) as T
}

export const goalsApi = {
  list: () =>
    send<{ goals: LifeGoal[]; fitness_goals: FitnessProgress[] }>('', 'GET'),
  create: (input: GoalInput) => send<LifeGoal>('', 'POST', input),
  patch: (id: string, input: Partial<Omit<LifeGoal, 'id'>>) =>
    send<LifeGoal>(`/${id}`, 'PATCH', input),
  remove: (id: string) => send<void>(`/${id}`, 'DELETE'),
}
