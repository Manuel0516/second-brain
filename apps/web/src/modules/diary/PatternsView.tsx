import { useEffect, useState } from 'react'
import { format, parseISO } from 'date-fns'
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Card } from '../../components/Card'
import { ProgressBar } from '../../components/ProgressBar'
import { Segmented } from '../../components/Segmented'
import { askAssistant } from '../../lib/assistant'
import {
  diaryApi,
  RATINGS,
  type EntrySummary,
  type Finding,
  type Patterns,
  type Rating,
} from './api'

const LABELS: Record<Rating, string> = {
  mood: 'Mood',
  energy: 'Energy',
  focus: 'Focus',
  stress: 'Stress',
}
const tooltipStyle = {
  background: 'var(--bg-elevated)',
  border: '1px solid var(--border-strong)',
  borderRadius: 'var(--r-md)',
  fontSize: '12px',
  color: 'var(--text-primary)',
}
const axisTick = { fontSize: 10, fill: 'var(--text-tertiary)' }
const shortDay = (day: string) => format(parseISO(day), 'd MMM')

function strengthWord({ strength }: Finding) {
  const size = Math.abs(strength)
  return size >= 0.6 ? 'Strong' : size >= 0.4 ? 'Moderate' : 'Weak'
}

/** One point per day; several entries about it are averaged, as in the search. */
function daily(entries: EntrySummary[], rating: Rating) {
  const days = new Map<string, number[]>()
  for (const entry of entries) {
    const value = entry[rating]
    if (value !== null)
      days.set(entry.date, [...(days.get(entry.date) ?? []), value])
  }
  return [...days]
    .map(([date, values]) => ({
      date,
      value: values.reduce((sum, value) => sum + value, 0) / values.length,
    }))
    .reverse()
}

export function PatternsView({ entries }: { entries: EntrySummary[] }) {
  const [patterns, setPatterns] = useState<Patterns | null>(null)
  const [error, setError] = useState('')
  const [rating, setRating] = useState<Rating>('mood')

  useEffect(() => {
    let active = true
    diaryApi.patterns().then(
      (found) => active && setPatterns(found),
      (reason) =>
        active &&
        setError(
          reason instanceof Error ? reason.message : 'Could not load patterns.',
        ),
    )
    return () => {
      active = false
    }
  }, [])

  const series = daily(entries, rating)
  const waiting = patterns && patterns.recorded_days < patterns.needed_days

  return (
    <main className="notes-page diary-page">
      <div className="diary-head">
        <h1>Patterns</h1>
      </div>
      {error && (
        <div className="notes-error" role="alert">
          {error}
        </div>
      )}
      {series.length > 1 && (
        <Card animate={false}>
          <Segmented
            ariaLabel="Rating to chart"
            options={[...RATINGS]}
            labels={LABELS}
            value={rating}
            onChange={setRating}
          />
          <ResponsiveContainer width="100%" height={200}>
            <LineChart data={series}>
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="var(--border-grid)"
              />
              <XAxis
                dataKey="date"
                tick={axisTick}
                tickFormatter={shortDay}
                axisLine={false}
                tickLine={false}
                minTickGap={24}
              />
              <YAxis
                domain={[1, 5]}
                ticks={[1, 2, 3, 4, 5]}
                tick={axisTick}
                axisLine={false}
                tickLine={false}
                width={24}
              />
              <Tooltip
                contentStyle={tooltipStyle}
                labelFormatter={(label) => shortDay(String(label))}
              />
              <Line
                type="monotone"
                dataKey="value"
                name={LABELS[rating]}
                stroke="var(--accent)"
                strokeWidth={1.8}
                dot={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </Card>
      )}
      {!patterns ? (
        !error && (
          <div
            className="notes-body-skeleton"
            aria-label="Looking for patterns"
          >
            <div className="skeleton" />
            <div className="skeleton" />
          </div>
        )
      ) : waiting ? (
        <Card animate={false}>
          <ProgressBar
            label="Days recorded"
            value={patterns.recorded_days}
            max={patterns.needed_days}
            sublabel={`${patterns.recorded_days} / ${patterns.needed_days}`}
          />
          <p className="diary-note">
            With fewer days, almost anything looks like a pattern. An entry with
            only a few taps counts; writing is optional.
          </p>
        </Card>
      ) : (
        <>
          {patterns.findings.map((finding) => (
            <Card key={`${finding.outcome}-${finding.factor}`} animate={false}>
              <p className="diary-finding">{finding.text}</p>
              <p className="diary-note">
                Average {finding.high_average} on the {finding.high_days} days{' '}
                {finding.factor.startsWith('wore:')
                  ? 'you wore it'
                  : 'with more'}
                , {finding.low_average} on the other {finding.low_days}.{' '}
                {strengthWord(finding)} link over {finding.days} days.
              </p>
              <div>
                <button
                  type="button"
                  className="btn sm"
                  onClick={() =>
                    askAssistant(
                      `My diary shows this pattern: "${finding.text}" Help me plan a small experiment to test whether it is cause or coincidence.`,
                    )
                  }
                >
                  Plan an experiment
                </button>
              </div>
            </Card>
          ))}
          {!patterns.findings.length && (
            <p className="diary-note">
              Nothing stands out from chance yet, over {patterns.recorded_days}{' '}
              days. That is a normal result; keep recording.
            </p>
          )}
          <p className="diary-note">
            {patterns.tested} combinations checked. {patterns.note}
          </p>
        </>
      )}
    </main>
  )
}
