import { useEffect, useState } from 'react'
import { format, parseISO } from 'date-fns'
import { Card } from '../../components/Card'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { ProgressBar } from '../../components/ProgressBar'
import { useSettings } from '../../context/SettingsContext'
import { toDisplayWeight } from '../fitness/units'
import {
  goalsApi,
  type FitnessProgress,
  type GoalInput,
  type LifeGoal,
} from './api'
import { GoalDialog } from './GoalDialog'
import { GoalsIcon } from './GoalsIcon'
import './goals.css'

const day = (date: string) => format(parseISO(date), 'd MMM yyyy')

function Progress({ item }: { item: FitnessProgress }) {
  const { settings } = useSettings()
  const isWeight = item.unit === 'kg'
  const unit = isWeight ? settings.fitness_weight_unit : item.unit
  const show = (value: number) =>
    isWeight ? toDisplayWeight(value, settings.fitness_weight_unit) : value
  if (item.current === null)
    return (
      <span className="progress-meta">
        Nothing logged yet · target {show(item.target)} {unit}
      </span>
    )
  if (item.is_body_metric) {
    const left = show(Math.abs(item.current - item.target))
    return (
      <span className="progress-meta">
        {show(item.current)} {unit} now · {left} {unit} to go
      </span>
    )
  }
  return (
    <ProgressBar
      value={item.current}
      max={item.target}
      sublabel={`${show(item.current)} / ${show(item.target)} ${unit}`}
    />
  )
}

/** Life goals by category. Lives in the diary, at /diary/goals. */
export function GoalsView() {
  const [goals, setGoals] = useState<LifeGoal[] | null>(null)
  const [fitness, setFitness] = useState<FitnessProgress[]>([])
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<LifeGoal | 'new' | null>(null)
  const [deleting, setDeleting] = useState<LifeGoal | null>(null)

  const fail = (reason: unknown) =>
    setError(reason instanceof Error ? reason.message : 'Something went wrong.')
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== 'visible') return
      goalsApi.list().then((found) => {
        setGoals(found.goals)
        setFitness(found.fitness_goals)
      }, fail)
    }
    refresh()
    // Goals may have been changed from ChatGPT meanwhile.
    document.addEventListener('visibilitychange', refresh)
    return () => document.removeEventListener('visibilitychange', refresh)
  }, [])

  const all = goals ?? []
  const open = all.filter((goal) => !goal.achieved_on)
  const achieved = all.filter((goal) => goal.achieved_on)
  const categories = [...new Set(all.map((goal) => goal.category))].sort(
    (a, b) => a.localeCompare(b),
  )
  const replace = (goal: LifeGoal) =>
    setGoals((current) =>
      (current ?? []).map((item) => (item.id === goal.id ? goal : item)),
    )

  const toggle = (goal: LifeGoal) => {
    const achieved_on = goal.achieved_on
      ? null
      : format(new Date(), 'yyyy-MM-dd')
    setError('')
    replace({ ...goal, achieved_on })
    goalsApi.patch(goal.id, { achieved_on }).catch((reason) => {
      replace(goal)
      fail(reason)
    })
  }
  const save = async (input: GoalInput) => {
    if (editing === 'new') {
      const made = await goalsApi.create(input)
      setGoals((current) => [...(current ?? []), made])
    } else if (editing) replace(await goalsApi.patch(editing.id, input))
    setError('')
    setEditing(null)
  }
  const remove = async (goal: LifeGoal) => {
    setDeleting(null)
    try {
      await goalsApi.remove(goal.id)
      setGoals((current) => (current ?? []).filter((g) => g.id !== goal.id))
      setEditing(null)
    } catch (reason) {
      setEditing(null)
      fail(reason)
    }
  }

  const list = (items: LifeGoal[]) => (
    <ul className="goal-list">
      {items.map((goal) => {
        const linked = fitness.find((item) => item.id === goal.fitness_goal_id)
        return (
          <li key={goal.id}>
            <label className="goal-check">
              <input
                type="checkbox"
                checked={goal.achieved_on !== null}
                aria-label={`Achieved: ${goal.title}`}
                onChange={() => toggle(goal)}
              />
            </label>
            <button
              type="button"
              className="goal-body"
              onClick={() => setEditing(goal)}
            >
              <span className="goal-title">
                {goal.title}
                {(goal.achieved_on ?? goal.target_date) && (
                  <small>
                    {goal.achieved_on
                      ? day(goal.achieved_on)
                      : `by ${day(goal.target_date!)}`}
                  </small>
                )}
              </span>
              {goal.note && <span className="goal-note">{goal.note}</span>}
              {linked && <Progress item={linked} />}
            </button>
          </li>
        )
      })}
    </ul>
  )

  return (
    <main className="notes-page diary-page goals-page">
      <div className="diary-head">
        <h1>
          <GoalsIcon /> Goals
        </h1>
        <button
          type="button"
          className="btn primary"
          onClick={() => setEditing('new')}
        >
          New goal
        </button>
      </div>
      {error && (
        <p className="notes-error" role="alert">
          {error}
        </p>
      )}
      {goals && open.length === 0 && (
        <p className="diary-note">
          No open goals. Add anything you want to accomplish, big or small.
        </p>
      )}
      {categories.map((name) => {
        const items = open.filter((goal) => goal.category === name)
        return (
          items.length > 0 && (
            <Card key={name}>
              <h2>{name}</h2>
              {list(items)}
            </Card>
          )
        )
      })}
      {achieved.length > 0 && (
        <details>
          <summary>Achieved ({achieved.length})</summary>
          <Card>{list(achieved)}</Card>
        </details>
      )}
      {editing && !deleting && (
        <GoalDialog
          goal={editing === 'new' ? null : editing}
          categories={categories}
          fitnessGoals={fitness}
          onSave={save}
          onDelete={() => editing !== 'new' && setDeleting(editing)}
          onClose={() => setEditing(null)}
        />
      )}
      <ConfirmDialog
        open={deleting !== null}
        message="Delete this goal?"
        detail={`“${deleting?.title ?? ''}” cannot be restored. To keep it, check it off instead.`}
        onConfirm={() => deleting && void remove(deleting)}
        onCancel={() => setDeleting(null)}
      />
    </main>
  )
}
