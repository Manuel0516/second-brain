import { useState } from 'react'
import { createBodyMetric } from './api'
import { useSettings } from '../../context/SettingsContext'
import { Field } from '../../components/Field'
import { fromDisplayWeight, parseDecimal } from './units'

interface BodyMetricFormProps {
  onSaved: () => void
}

export function BodyMetricForm({ onSaved }: BodyMetricFormProps) {
  const { settings } = useSettings()
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [weight, setWeight] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const value = parseDecimal(weight)
    if (value == null) return
    setSubmitting(true)
    setError(null)
    try {
      const d = new Date(date + 'T12:00:00Z')
      await createBodyMetric({
        date: d.toISOString(),
        weight: fromDisplayWeight(value, settings.fitness_weight_unit),
        measurements: {},
      })
      setWeight('')
      onSaved()
    } catch {
      setError('Failed to log body metric')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fitness-section">
      <h3 className="fitness-section-title" style={{ margin: '0 0 10px' }}>
        Log Body Metrics
      </h3>
      <form className="cal-card fit-metric-form" onSubmit={handleSubmit}>
        <div className="fit-metric-form-grid">
          <Field label="Date">
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </Field>
          <Field label={`Weight (${settings.fitness_weight_unit})`}>
            <input
              type="text"
              inputMode="decimal"
              pattern="[0-9]*[.,]?[0-9]*"
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
              placeholder="72.5"
              required
            />
          </Field>
          <div className="cal-card-actions">
            <button
              type="submit"
              className="primary"
              disabled={submitting || parseDecimal(weight) == null}
            >
              {submitting ? 'Saving…' : 'Log'}
            </button>
          </div>
        </div>
        {error && <p className="fit-form-error">{error}</p>}
      </form>
    </div>
  )
}
