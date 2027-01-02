import { useState, type FormEvent } from 'react'
import { OutfitPreview } from './OutfitPreview'
import {
  wardrobeRequest,
  type Garment,
  type Outfit,
  type OutfitSuggestions,
} from './api'

export function OutfitAssistant({
  mode,
  embedded = false,
  date,
  onDateChange,
  calendarId,
  timezone,
  garments,
  onOpenGarment,
  onSaved,
}: {
  embedded?: boolean
  mode: 'outfits' | 'weather'
  date: string
  onDateChange: (value: string) => void
  calendarId: string
  timezone: string
  /** In the order they should be shown. */
  garments: Garment[]
  onOpenGarment: (garment: Garment) => void
  onSaved: () => Promise<void>
}) {
  const [occasion, setOccasion] = useState('')
  const [result, setResult] = useState<OutfitSuggestions | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState<Record<number, string>>({})
  const [planned, setPlanned] = useState<number[]>([])
  async function generate(event: FormEvent) {
    event.preventDefault()
    if (!date) {
      setError('Choose a planning date first')
      return
    }
    setBusy(true)
    setError('')
    try {
      setResult(
        await wardrobeRequest<OutfitSuggestions>('ai/suggestions', 'POST', {
          mode,
          date,
          occasion,
        }),
      )
      setSaved({})
      setPlanned([])
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not generate outfits',
      )
    } finally {
      setBusy(false)
    }
  }
  async function accept(index: number, schedule: boolean) {
    if (!result) return
    setBusy(true)
    setError('')
    try {
      let id = saved[index]
      if (!id) {
        const outfit = await wardrobeRequest<Outfit>(
          'outfits',
          'POST',
          result.outfits[index],
        )
        id = outfit.id
        setSaved((prev) => ({ ...prev, [index]: id }))
      }
      if (schedule) {
        await wardrobeRequest('schedule', 'POST', {
          outfit_id: id,
          calendar_id: calendarId,
          date: result.date,
          timezone,
        })
        setPlanned((prev) => [...prev, index])
      }
      await onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save outfit')
    } finally {
      setBusy(false)
    }
  }
  const events = result?.calendar_events ?? []
  return (
    <section
      className="wardrobe-assistant"
      aria-label={
        mode === 'weather' ? 'Weather outfit planner' : 'AI outfit assistant'
      }
    >
      <form className="wardrobe-prompt" onSubmit={generate}>
        <fieldset disabled={busy}>
          <input
            className="input"
            aria-label="Occasion or preferences"
            maxLength={500}
            value={occasion}
            onChange={(event) => setOccasion(event.target.value)}
            placeholder={
              mode === 'weather'
                ? 'Dress for the weather — any plans?'
                : 'Suggest outfits for…'
            }
          />
          {!embedded && (
            <input
              className="input wardrobe-prompt-date"
              aria-label="Outfit date"
              required
              type="date"
              value={date}
              onChange={(event) => onDateChange(event.target.value)}
            />
          )}
          <button className="btn primary" type="submit">
            {busy ? 'Working…' : 'Suggest'}
          </button>
        </fieldset>
      </form>
      {error && (
        <p className="wardrobe-error" role="alert">
          {error}
        </p>
      )}
      {result && (
        <p className="wardrobe-context">
          {result.weather && (
            <>
              {result.weather.location} · {result.weather.min_c}–
              {result.weather.max_c} °C · Rain {result.weather.rain_probability}
              % · Wind {result.weather.wind_kmh} km/h ·{' '}
              <a
                href="https://open-meteo.com/"
                target="_blank"
                rel="noreferrer"
              >
                Open-Meteo
              </a>
              {' · '}
            </>
          )}
          {events.length
            ? events.map((event) => event.title).join(', ')
            : 'No events that day'}
        </p>
      )}
      {result && (
        <div className="wardrobe-ai-choices">
          {result.outfits.map((outfit, index) => (
            <article className="wardrobe-outfit" key={index}>
              <OutfitPreview
                outfit={outfit}
                garments={garments.filter((item) =>
                  outfit.garment_ids.includes(item.id),
                )}
                onOpen={onOpenGarment}
              />
              <div>
                <h3>{outfit.name}</h3>
                {outfit.notes && (
                  <p className="wardrobe-tile-meta">{outfit.notes}</p>
                )}
              </div>
              <div className="cal-card-actions wardrobe-form-actions">
                <button
                  type="button"
                  className="ghost"
                  disabled={busy || Boolean(saved[index])}
                  onClick={() => void accept(index, false)}
                >
                  {saved[index] ? 'Saved' : 'Save'}
                </button>
                {mode === 'weather' && (
                  <button
                    type="button"
                    className="primary"
                    disabled={busy || !calendarId || planned.includes(index)}
                    onClick={() => void accept(index, true)}
                  >
                    {planned.includes(index)
                      ? 'Scheduled'
                      : 'Save and schedule'}
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
