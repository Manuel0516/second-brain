import { useEffect, useState } from 'react'
import type { BodyMetric } from './api'
import { deleteBodyMetric, fetchBodyMetrics } from './api'
import { CloseIcon } from '../../components/CloseIcon'

export function BodyMetricLog() {
  const [metrics, setMetrics] = useState<BodyMetric[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [showAllMetrics, setShowAllMetrics] = useState(false)

  useEffect(() => {
    fetchBodyMetrics()
      .then(setMetrics)
      .catch(() => setError('Failed to load body metrics'))
      .finally(() => setLoading(false))
  }, [])

  async function handleDelete(metricId: string) {
    setDeleting(metricId)
    try {
      await deleteBodyMetric(metricId)
      const data = await fetchBodyMetrics()
      setMetrics(data)
    } catch {
      setError('Failed to delete entry')
    } finally {
      setDeleting(null)
    }
  }

  function formatDate(iso: string): string {
    const d = new Date(iso)
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  }

  const recentMetrics = showAllMetrics ? metrics : metrics.slice(0, 3)
  const hasMoreMetrics = metrics.length > 3

  return (
    <div className="fitness-section" style={{ display: 'grid', gap: '14px' }}>
      {/* Recent entries */}
      {!loading && recentMetrics.length > 0 && (
        <div>
          <h3
            className="fitness-section-title"
            style={{ margin: '20px 0 14px' }}
          >
            Loged Body Metrics
          </h3>
          <div style={{ display: 'grid', gap: '2px' }}>
            {recentMetrics.map((metric, i) => (
              <div
                key={metric.id}
                className="fit-body-metric-row"
                style={{ animationDelay: `${i * 18}ms` }}
              >
                <span className="fit-body-metric-date">
                  {formatDate(metric.date)}
                </span>
                <span className="fit-body-metric-value">
                  {metric.weight ? `${metric.weight} kg` : '—'}
                </span>
                <button
                  className="fit-body-metric-delete"
                  onClick={() => handleDelete(metric.id)}
                  disabled={deleting === metric.id}
                  title="Delete"
                  style={{ opacity: deleting === metric.id ? 0.5 : 1 }}
                >
                  <CloseIcon />
                </button>
              </div>
            ))}
          </div>
          {hasMoreMetrics && (
            <button
              className="fit-body-metric-more"
              onClick={() => setShowAllMetrics(!showAllMetrics)}
            >
              {showAllMetrics
                ? 'Show less'
                : 'Show all (' + metrics.length + ')'}
            </button>
          )}
        </div>
      )}
      {!loading && metrics.length === 0 && !error && (
        <p className="muted">No body metrics logged yet.</p>
      )}
    </div>
  )
}
