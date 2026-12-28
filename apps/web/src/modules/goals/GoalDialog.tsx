import { useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { Field } from '../../components/Field'
import { useDialogFocus } from '../../components/useDialogFocus'
import type { FitnessProgress, GoalInput, LifeGoal } from './api'

const SUGGESTED = ['Health', 'Fitness', 'Languages', 'Homelab', 'Projects']

/** Create or edit a goal. Only a title is needed. */
export function GoalDialog({
  goal,
  categories,
  fitnessGoals,
  onSave,
  onDelete,
  onClose,
}: {
  goal: LifeGoal | null
  categories: string[]
  fitnessGoals: FitnessProgress[]
  onSave: (input: GoalInput) => Promise<void>
  onDelete: () => void
  onClose: () => void
}) {
  const titleId = useId()
  const listId = useId()
  const dialogRef = useRef<HTMLFormElement>(null)
  const [input, setInput] = useState<GoalInput>({
    title: goal?.title ?? '',
    category: goal?.category ?? '',
    note: goal?.note ?? '',
    target_date: goal?.target_date ?? null,
    fitness_goal_id: goal?.fitness_goal_id ?? null,
  })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  useDialogFocus({ open: true, dialogRef, onEscape: onClose })
  const set = (patch: Partial<GoalInput>) =>
    setInput((current) => ({ ...current, ...patch }))

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    setSaving(true)
    try {
      await onSave({ ...input, category: input.category.trim() || 'Life' })
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : 'Could not save the goal.',
      )
      setSaving(false)
    }
  }

  return createPortal(
    <div
      className="scope-prompt"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <form className="scope-card goal-form" ref={dialogRef} onSubmit={save}>
        <h3 id={titleId}>{goal ? 'Edit goal' : 'New goal'}</h3>
        <Field label="Goal">
          <input
            value={input.title}
            maxLength={200}
            required
            pattern=".*\S.*"
            placeholder="Learn Swedish"
            onChange={(event) => set({ title: event.target.value })}
          />
        </Field>
        <Field label="Category">
          <input
            value={input.category}
            maxLength={60}
            list={listId}
            placeholder="Life"
            onChange={(event) => set({ category: event.target.value })}
          />
        </Field>
        <datalist id={listId}>
          {[...new Set([...categories, ...SUGGESTED])].map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        <Field label="Why, or how">
          <textarea
            value={input.note}
            maxLength={5000}
            onChange={(event) => set({ note: event.target.value })}
          />
        </Field>
        <Field label="By (optional)">
          <input
            type="date"
            value={input.target_date ?? ''}
            onChange={(event) =>
              set({ target_date: event.target.value || null })
            }
          />
        </Field>
        {fitnessGoals.length > 0 ? (
          <Field label="Progress from Fitness">
            <select
              value={input.fitness_goal_id ?? ''}
              onChange={(event) =>
                set({ fitness_goal_id: event.target.value || null })
              }
            >
              <option value="">Not linked</option>
              {fitnessGoals.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label} · {item.target} {item.unit}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <p>
            To follow weight or strength here, add a goal in{' '}
            <Link to="/fitness?tab=stats">Fitness</Link> first.
          </p>
        )}
        {error && (
          <p className="goal-error" role="alert">
            {error}
          </p>
        )}
        <div className="goal-form-actions">
          {goal && (
            <button type="button" className="btn danger" onClick={onDelete}>
              Delete
            </button>
          )}
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn primary" disabled={saving}>
            Save
          </button>
        </div>
      </form>
    </div>,
    document.body,
  )
}
