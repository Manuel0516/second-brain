import { LineChart, Line, ResponsiveContainer } from 'recharts'

interface BodyWeightCardProps {
  lastWeight: number | null
  weightUnit: string
  metrics: { date: string; weight: number | null }[]
  trend: number | null
  onOpenLog: () => void
}

/**
 * Shared body weight card — extracted from Fitness.tsx sidebar.
 * Used by both Fitness and Food modules.
 */
export function BodyWeightCard({
  lastWeight,
  weightUnit,
  metrics,
  trend,
  onOpenLog,
}: BodyWeightCardProps) {
  return (
    <div
      className="body-weight-card"
      role="button"
      tabIndex={0}
      onClick={onOpenLog}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onOpenLog()
        }
      }}
    >
      <div className="body-weight-label">Body</div>
      <div className="body-weight-value">
        {lastWeight != null ? `${lastWeight} ${weightUnit}` : '—'}
      </div>
      {/* Mini sparkline */}
      {metrics.length > 1 && (
        <div style={{ height: '36px', marginTop: '4px' }}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={metrics.slice(-14)}>
              <Line
                type="monotone"
                dataKey="weight"
                stroke="var(--accent)"
                strokeWidth={1.5}
                dot={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
      <div className="body-weight-meta">
        {trend != null ? `Trend: ${trend} ${weightUnit}` : '—'}
      </div>
    </div>
  )
}
